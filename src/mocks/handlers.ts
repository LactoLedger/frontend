// Dev/test mocks (MSW). When the backend implements an endpoint, delete its handler here.
// Why: no real Staff/Admin account can log in yet (ADR-0004 risk, TBD-18), so mocks are the only way to see the screens.
// Mocks never compute pricing: every nf, snf and payoutAmount is a fixed fake.
import { http, HttpResponse } from "msw";
import { db, MOCK_CENTER, registrationComplete, seedFarmers } from "./mockDb";
import type { MockFarmer, MockStaff } from "./mockDb";

// Demo credentials exist only in this file. Never real accounts.
const DEMO_ADMIN = { username: "demo-admin", password: "demo-password" };
const DEMO_STAFF = { username: "demo-staff", password: "demo-password" };
// This pair returns a non-Staff/Admin role so the /403 path can be seen in a browser.
const DEMO_BAD_ROLE = { username: "demo-farmer", password: "demo-password" };
const ADMIN_TOKEN = "mock-token";
const STAFF_TOKEN = "mock-token-staff";
const MOCK_SESSION_MS = 10 * 60 * 1000; // short fake expiry

// Initial Farmers, for tests that need ids and numbers. The live (mutable) data is in mockDb.
export const MOCK_FARMERS = seedFarmers().map((farmer) => ({
  ...farmer,
  registrationComplete: farmer.consentSignatureCaptured,
}));

type Caller = "ADMIN" | "STAFF" | null;

function callerOf(request: Request): Caller {
  const header = request.headers.get("Authorization");
  if (header === `Bearer ${ADMIN_TOKEN}`) return "ADMIN";
  if (header === `Bearer ${STAFF_TOKEN}`) return "STAFF";
  return null;
}

const unauthorized = () =>
  fail(401, "Invalid or expired authentication token");

function fail(status: number, error: string) {
  return HttpResponse.json({ success: false, data: null, error, meta: null }, { status });
}

function ok(data: unknown, meta: unknown = null, status = 200) {
  return HttpResponse.json({ success: true, data, error: null, meta }, { status });
}

const forbidden = () => fail(403, "Insufficient privileges for this action");
const notFound = () => fail(404, "Resource not found");
const invalid = () => fail(400, "Invalid request");

const byteLength = (text: string) => new TextEncoder().encode(text).length;
const isText = (value: unknown): value is string => typeof value === "string";

function farmerRecord(farmer: MockFarmer) {
  return {
    farmerId: farmer.farmerId,
    collectionCenterId: MOCK_CENTER.collectionCenterId,
    mobileNumber: farmer.mobileNumber,
    phoneType: farmer.phoneType,
    consentSignatureCaptured: farmer.consentSignatureCaptured,
    consentTimestamp: farmer.consentTimestamp,
    registrationComplete: registrationComplete(farmer),
  };
}

// Never contains any account number (masked or not).
function farmerDetail(farmer: MockFarmer) {
  return {
    ...farmerRecord(farmer),
    contactDetails: farmer.contactDetails,
    bankName: farmer.bankName,
    accountHolderName: farmer.accountHolderName,
    bankDisbursementEligible: farmer.accountNumber !== null,
    farmerPortalEligible: farmer.phoneType === "SMARTPHONE",
  };
}

// Last four characters only when the number has at least 8 characters, otherwise fully masked.
export function maskAccountNumber(accountNumber: string): string {
  return accountNumber.length >= 8
    ? "*".repeat(accountNumber.length - 4) + accountNumber.slice(-4)
    : "*".repeat(accountNumber.length);
}

function paged<T>(items: T[], searchParams: URLSearchParams) {
  const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 20) || 20));
  const start = (page - 1) * limit;
  return {
    data: items.slice(start, start + limit),
    meta: { total: items.length, page, limit, totalPages: Math.ceil(items.length / limit) },
  };
}

export const handlers = [
  http.post("*/api/v1/auth/staff/login", async ({ request }) => {
    const body = (await request.json()) as { username?: string; password?: string };
    const matches = (pair: { username: string; password: string }) =>
      body.username === pair.username && body.password === pair.password;
    if (matches(DEMO_ADMIN) || matches(DEMO_STAFF) || matches(DEMO_BAD_ROLE)) {
      return ok({
        token: matches(DEMO_STAFF) ? STAFF_TOKEN : ADMIN_TOKEN,
        tokenType: "Bearer",
        expiresAt: new Date(Date.now() + MOCK_SESSION_MS).toISOString(),
        role: matches(DEMO_ADMIN)
          ? "COLLECTION_CENTER_ADMIN"
          : matches(DEMO_STAFF)
            ? "COLLECTION_CENTER_STAFF"
            : "FARMER",
      });
    }
    return fail(401, "Invalid credentials");
  }),

  // ---- Collection Centers and Staff/Admin accounts (SRS §4.3.4, implemented in the backend) ----

  http.get("*/api/v1/collection-centers", ({ request }) => {
    if (!callerOf(request)) return unauthorized();
    return ok([MOCK_CENTER], { total: 1, page: 1, limit: 20, totalPages: 1 });
  }),

  // Admin only. The created center is NOT visible to its creator and has no Admin yet (TBD-18).
  http.post("*/api/v1/collection-centers", async ({ request }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const name = isText(body?.name) ? body.name.trim() : "";
    const region = isText(body?.region) ? body.region.trim() : "";
    if (!name || name.length > 150 || !region || region.length > 100) return invalid();
    return ok({ collectionCenterId: `mock-center-${db.staff.length + 100}`, name, region }, null, 201);
  }),

  http.get("*/api/v1/collection-centers/:id", ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    return params.id === MOCK_CENTER.collectionCenterId ? ok(MOCK_CENTER) : notFound();
  }),

  http.get("*/api/v1/collection-centers/:id/staff", ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    if (params.id !== MOCK_CENTER.collectionCenterId) return notFound();
    const sorted = [...db.staff].sort((a, b) => a.username.localeCompare(b.username));
    const { data, meta } = paged(sorted, new URL(request.url).searchParams);
    return ok(data, meta);
  }),

  http.post("*/api/v1/collection-centers/:id/staff", async ({ request, params }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    if (params.id !== MOCK_CENTER.collectionCenterId) return notFound();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const username = body?.username;
    const password = body?.password;
    if (
      !isText(username) ||
      !/^\S{1,50}$/u.test(username) ||
      !isText(password) ||
      password.length < 8 ||
      byteLength(password) > 72 ||
      (body?.role !== "STAFF" && body?.role !== "ADMIN")
    ) {
      return invalid();
    }
    if (db.staff.some((s) => s.username.toLowerCase() === username.toLowerCase())) {
      return fail(409, "Username already in use");
    }
    const account: MockStaff = {
      staffId: `staff-${db.staff.length + 1}`,
      username,
      role: body.role,
      collectionCenterId: MOCK_CENTER.collectionCenterId,
    };
    db.staff.push(account);
    return ok(account, null, 201);
  }),

  // ---- Farmers (SRS §4.3.4, implemented in the backend) ----

  http.get("*/api/v1/farmers", ({ request }) => {
    if (!callerOf(request)) return unauthorized();
    const params = new URL(request.url).searchParams;
    const page = params.has("page") ? Number(params.get("page")) : 1;
    const limit = params.has("limit") ? Number(params.get("limit")) : 20;
    const search = (params.get("search") ?? "").trim();
    const sort = params.get("sort") ?? "createdAt";
    const order = params.get("order") ?? "desc";
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      search.length > 20 ||
      (sort !== "mobileNumber" && sort !== "createdAt") ||
      (order !== "asc" && order !== "desc")
    ) {
      return invalid();
    }
    const direction = order === "desc" ? -1 : 1;
    const matching = db.farmers
      .filter((farmer) => farmer.mobileNumber.startsWith(search))
      .sort((a, b) => {
        const left = String(a[sort as keyof MockFarmer] ?? "");
        const right = String(b[sort as keyof MockFarmer] ?? "");
        return (left < right ? -1 : left > right ? 1 : 0) * direction;
      })
      .map((farmer) => ({
        farmerId: farmer.farmerId,
        mobileNumber: farmer.mobileNumber,
        phoneType: farmer.phoneType,
        registrationComplete: registrationComplete(farmer),
        bankDisbursementEligible: farmer.accountNumber !== null,
        createdAt: farmer.createdAt,
      }));
    const start = (page - 1) * limit;
    return ok(matching.slice(start, start + limit), {
      total: matching.length,
      page,
      limit,
      totalPages: Math.ceil(matching.length / limit),
    });
  }),

  http.post("*/api/v1/farmers", async ({ request }) => {
    if (!callerOf(request)) return unauthorized();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const mobile = isText(body?.mobileNumber) ? body.mobileNumber.trim() : "";
    if (mobile === "") return fail(400, "Registered mobile number is required");
    const contact = body?.contactDetails;
    if (
      mobile.length > 20 ||
      (body?.phoneType !== "FEATURE_PHONE" && body?.phoneType !== "SMARTPHONE") ||
      (contact !== undefined && contact !== null && (!isText(contact) || contact.trim().length > 255))
    ) {
      return invalid();
    }
    if (db.farmers.some((farmer) => farmer.mobileNumber === mobile)) {
      return fail(409, "Mobile number already registered");
    }
    const farmer: MockFarmer = {
      farmerId: `00000000-0000-4000-8000-${String(db.farmers.length + 1000).padStart(12, "0")}`,
      mobileNumber: mobile,
      phoneType: body.phoneType,
      contactDetails: isText(contact) && contact.trim() !== "" ? contact.trim() : null,
      consentSignatureCaptured: false,
      consentTimestamp: null,
      bankName: null,
      accountHolderName: null,
      accountNumber: null,
      createdAt: new Date().toISOString(),
    };
    db.farmers.push(farmer);
    return ok(farmerRecord(farmer), null, 201);
  }),

  http.get("*/api/v1/farmers/:id", ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    const farmer = db.farmers.find((f) => f.farmerId === params.id);
    return farmer ? ok(farmerDetail(farmer)) : notFound();
  }),

  // First call wins: the SERVER sets the time; a repeat call returns the original record.
  http.post("*/api/v1/farmers/:id/consent", ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    const farmer = db.farmers.find((f) => f.farmerId === params.id);
    if (!farmer) return notFound();
    if (!farmer.consentSignatureCaptured) {
      farmer.consentSignatureCaptured = true;
      farmer.consentTimestamp = new Date().toISOString();
    }
    return ok(farmerRecord(farmer));
  }),

  http.put("*/api/v1/farmers/:id/bank-details", async ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    const farmer = db.farmers.find((f) => f.farmerId === params.id);
    if (!farmer) return notFound();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const bankName = isText(body?.bankName) ? body.bankName.trim() : "";
    const accountNumber = isText(body?.accountNumber) ? body.accountNumber.trim() : "";
    const holder = isText(body?.accountHolderName) ? body.accountHolderName.trim() : "";
    if (
      !bankName ||
      bankName.length > 100 ||
      !accountNumber ||
      accountNumber.length > 50 ||
      byteLength(accountNumber) > 150 ||
      !holder ||
      holder.length > 100
    ) {
      return invalid();
    }
    farmer.bankName = bankName;
    farmer.accountNumber = accountNumber;
    farmer.accountHolderName = holder;
    return ok({
      farmerId: farmer.farmerId,
      bankName,
      maskedAccountNumber: maskAccountNumber(accountNumber),
      accountHolderName: holder,
      bankDisbursementEligible: true,
    });
  }),

  http.patch("*/api/v1/farmers/:id/phone-type", async ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    const farmer = db.farmers.find((f) => f.farmerId === params.id);
    if (!farmer) return notFound();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (body?.phoneType !== "FEATURE_PHONE" && body?.phoneType !== "SMARTPHONE") return invalid();
    farmer.phoneType = body.phoneType; // setting the current value is a successful no-op
    return ok({
      farmerId: farmer.farmerId,
      phoneType: farmer.phoneType,
      farmerPortalEligible: farmer.phoneType === "SMARTPHONE",
    });
  }),

  http.patch("*/api/v1/farmers/:id/contact-details", async ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    const farmer = db.farmers.find((f) => f.farmerId === params.id);
    if (!farmer) return notFound();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const contact = body?.contactDetails;
    if (contact !== undefined && contact !== null && (!isText(contact) || contact.trim().length > 255)) {
      return invalid();
    }
    farmer.contactDetails = isText(contact) && contact.trim() !== "" ? contact.trim() : null;
    return ok(farmerDetail(farmer));
  }),

  // ---- Inquiries. ASSUMED, delete when the backend implements them. ----

  // ASSUMED, not in the SRS: scoped to the caller's center, newest first.
  http.get("*/api/v1/inquiries", ({ request }) => {
    if (!callerOf(request)) return unauthorized();
    const newestFirst = [...db.inquiries].sort((a, b) =>
      a.submissionTimestamp < b.submissionTimestamp ? 1 : -1,
    );
    const { data, meta } = paged(newestFirst, new URL(request.url).searchParams);
    return ok(data, meta);
  }),

  // In the SRS (PUT /api/v1/inquiries/:id/reply) but not built in the backend. Admin only.
  http.put("*/api/v1/inquiries/:id/reply", async ({ request, params }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    const inquiry = db.inquiries.find((i) => i.inquiryId === params.id);
    if (!inquiry) return notFound();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const replyText = isText(body?.replyText) ? body.replyText : "";
    if (replyText.trim() === "") return fail(400, "Reply text is required");
    if (inquiry.replyText === null) {
      inquiry.replyText = replyText;
      inquiry.replyTimestamp = new Date().toISOString();
      inquiry.status = "REPLIED";
    }
    return ok(inquiry);
  }),

  // ---- Intakes. ASSUMED contract (Epic 5 not built). Delete when Epic 5 lands. ----

  http.post("*/api/v1/intakes", async ({ request }) => {
    if (!callerOf(request)) return unauthorized();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const numeric = ["volumeLiters", "lr", "fatPercent"] as const;
    if (
      !body ||
      typeof body.farmerId !== "string" ||
      typeof body.collectionCenterId !== "string" ||
      numeric.some((field) => typeof body[field] !== "number")
    ) {
      return fail(400, "Invalid or missing intake measurement");
    }
    if (body.collectionCenterId !== MOCK_CENTER.collectionCenterId) return forbidden();
    const farmer = db.farmers.find((f) => f.farmerId === body.farmerId);
    if (!farmer || !registrationComplete(farmer)) {
      return fail(404, "Farmer not found or registration incomplete");
    }
    // Fixed fake values; pricing lives only in the backend PricingEngine.
    return ok(
      {
        intakeId: "mock-intake-1",
        farmerId: body.farmerId,
        collectionCenterId: body.collectionCenterId,
        volumeLiters: body.volumeLiters,
        lr: body.lr,
        fatPercent: body.fatPercent,
        nf: 0,
        snf: 0,
        payoutAmount: 0,
      },
      null,
      201,
    );
  }),
];
