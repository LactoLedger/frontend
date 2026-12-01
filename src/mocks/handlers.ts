// Dev/test mocks (MSW). When the backend implements an endpoint, delete its handler here.
// Why: no real Staff/Admin account can log in yet (ADR-0004 risk, TBD-18), so mocks are the only way to see the screens.
// Mocks never compute pricing: every nf, snf and payoutAmount is a fixed fake.
import { http, HttpResponse } from "msw";
import { AGGREGATOR_TOKEN, createAggregateHandlers } from "./aggregateMocks";
import { db, MOCK_CENTER, registrationComplete, seedFarmers } from "./mockDb";
import type { MockDisbursement, MockFarmer, MockStaff } from "./mockDb";

// Demo credentials exist only in this file. Never real accounts.
const DEMO_ADMIN = { username: "demo-admin", password: "demo-password" };
const DEMO_STAFF = { username: "demo-staff", password: "demo-password" };
// This pair returns a non-Staff/Admin role so the /403 path can be seen in a browser.
const DEMO_BAD_ROLE = { username: "demo-farmer", password: "demo-password" };
const ADMIN_TOKEN = "mock-token";
const STAFF_TOKEN = "mock-token-staff";
// Short fake expiry. Dev only: VITE_MOCK_SESSION_SECONDS shortens it (e.g. 20) to try offline grace mode by hand.
const MOCK_SESSION_MS = (Number(import.meta.env.VITE_MOCK_SESSION_SECONDS) || 10 * 60) * 1000;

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

// ---- Farmer Portal (SRS 4.3.4, ADR-0004). Real login is impossible until credentials can be set (TBD-20). ----
// Demo Farmers exist only here. The mobile numbers are fake.
interface DemoPortalFarmer {
  mobileNumber: string;
  password: string | null; // null: FEATURE_PHONE, no password ever works
  token: string;
}
const DEMO_PORTAL_FARMERS: DemoPortalFarmer[] = [
  { mobileNumber: "0771000001", password: "demo-password", token: "mock-farmer-token-1" }, // SMARTPHONE, has history
  { mobileNumber: "0771000002", password: "demo-password", token: "mock-farmer-token-2" }, // SMARTPHONE, no history
  { mobileNumber: "0771000003", password: null, token: "mock-farmer-token-3" }, // FEATURE_PHONE
];

// Fixed fake dashboard data (the mock never computes anything). JSON NUMBERS, like the real backend:
// 12.50 arrives as 12.5 and 1250.00 as 1250, so the client has to pad to two decimals.
const DASHBOARD_MONTHS = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const row = <T,>(make: (month: string, index: number) => T) => DASHBOARD_MONTHS.map(make);
const DASHBOARD_WITH_HISTORY = {
  volumeTrend: row((month, i) => ({ month, totalVolumeLiters: [412.5, 380, 0, 455.75, 1250, 398][i] })),
  qualityTrend: row((month, i) => ({
    month,
    averageFatPercent: [4.2, 4.1, null, 4.35, 4, 4.3][i],
    averageSnfPercent: [8.5, 8.4, null, 8.6, 8.45, 8.5][i],
  })),
  earningsTrend: row((month, i) => ({
    month,
    earnedAmount: [20625, 19000, 0, 22787.5, 62500, 19900][i],
    paidAmount: [20000, 18000, 0, 0, 22000, 0][i],
    reversedAmount: [0, 0, 0, 0, 2000.5, 0][i],
  })),
};
const DASHBOARD_EMPTY = {
  volumeTrend: row((month) => ({ month, totalVolumeLiters: 0 })),
  qualityTrend: row((month) => ({ month, averageFatPercent: null, averageSnfPercent: null })),
  earningsTrend: row((month) => ({ month, earnedAmount: 0, paidAmount: 0, reversedAmount: 0 })),
};

// ONE body for every portal login failure (ADR-0004 F4): the cause must not be visible.
const PORTAL_LOGIN_FAILURE = "Invalid mobile number or password";

export type PortalCaller = { mobileNumber: string };

function portalCallerOf(request: Request): PortalCaller | null {
  const header = request.headers.get("Authorization");
  const farmer = DEMO_PORTAL_FARMERS.find(
    (candidate) => candidate.password !== null && header === `Bearer ${candidate.token}`,
  );
  return farmer ? { mobileNumber: farmer.mobileNumber } : null;
}

// Guard for every portal route handler: returns the caller, or the error response to send.
// 401 no/unknown token; 403 Staff or Admin token; 403 any farmerId or collectionCenterId parameter.
export function portalGuard(request: Request): PortalCaller | Response {
  const caller = portalCallerOf(request);
  if (!caller) return callerOf(request) ? forbidden() : unauthorized();
  const params = new URL(request.url).searchParams;
  if (params.has("farmerId") || params.has("collectionCenterId")) {
    return fail(403, "Not authorized to access this resource");
  }
  return caller;
}


// Guard for the aggregate routes: 401 no/unknown token; 403 any known Staff, Admin or Farmer mock token.
function aggregatorGuard(request: Request): Response | null {
  const header = request.headers.get("Authorization");
  if (header === `Bearer ${AGGREGATOR_TOKEN}`) return null;
  return callerOf(request) || portalCallerOf(request) ? forbidden() : unauthorized();
}

const notFound = () => fail(404, "Resource not found");
const invalid = () => fail(400, "Invalid request");

const byteLength = (text: string) => new TextEncoder().encode(text).length;
const isText = (value: unknown): value is string => typeof value === "string";

// Mirrors the server: spaces, hyphens and a leading "+" are ignored, and 947XXXXXXXX equals 07XXXXXXXX.
// The Farmer search is an EXACT match (SRS 4.3.4, ADR-0015 D1), never a prefix match.
export function canonicalMobile(value: string): string {
  const digits = value.replace(/[\s-]/g, "").replace(/^\+/, "");
  return /^94\d{9}$/.test(digits) ? `0${digits.slice(2)}` : digits;
}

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

// STRICT paging for the portal routes (the backend answers 400 outside page >= 1, limit 1..100).
function strictPaging(request: Request): { page: number; limit: number } | null {
  const params = new URL(request.url).searchParams;
  const read = (name: string, fallback: number) => {
    const raw = params.get(name);
    return raw === null ? fallback : /^\d+$/.test(raw) ? Number.parseInt(raw, 10) : Number.NaN;
  };
  const page = read("page", 1);
  const limit = read("limit", 20);
  return page >= 1 && limit >= 1 && limit <= 100 ? { page, limit } : null;
}

function pagedWindow<T>(items: T[], { page, limit }: { page: number; limit: number }) {
  const start = (page - 1) * limit;
  return ok(items.slice(start, start + limit), {
    total: items.length,
    page,
    limit,
    totalPages: Math.ceil(items.length / limit),
  });
}

// Documented magic values (Stage 5). The mock never knows or compares a balance.
export const MOCK_BALANCE = "12345.50"; // GET /farmers/:id/ledger always returns this constant
export const OVER_BALANCE_AMOUNT = "999999"; // POST /disbursements with this amount -> 409
export const LOST_RESPONSE_AMOUNT = "888888"; // saved, then the connection drops (retry with the same key)
const MOCK_UPLOAD_MAX_BYTES = 5 * 1024 * 1024; // mirrors PROOF_MAX_BYTES (backend limit, TBD-29)

type UploadProblem = "missing" | "too-large" | "wrong-type" | null;

// Validates a multipart file part: present, not empty, within the size limit, and PDF/JPEG/PNG by
// its first bytes (never by name or declared type).
async function checkUpload(part: FormDataEntryValue | null | undefined): Promise<UploadProblem> {
  if (part === null || part === undefined || typeof part === "string") return "missing";
  if (part.size === 0) return "missing";
  if (part.size > MOCK_UPLOAD_MAX_BYTES) return "too-large";
  const bytes = new Uint8Array(await part.slice(0, 8).arrayBuffer());
  const starts = (signature: number[]) => signature.every((value, i) => bytes[i] === value);
  const known =
    starts([0x25, 0x50, 0x44, 0x46, 0x2d]) ||
    starts([0xff, 0xd8, 0xff]) ||
    starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return known ? null : "wrong-type";
}

// Read shape (GET list and :id): the record plus reversedByDisbursementId. createdAt is UTC WITHOUT
// a zone suffix, like the real backend's LocalDateTime.
function readView(record: MockDisbursement) {
  const reversal = db.disbursements.find((d) => d.reversalOfDisbursementId === record.disbursementId);
  return {
    ...record,
    reversedByDisbursementId: reversal?.disbursementId ?? null,
    createdAt: record.createdAt.replace(/Z$/, ""),
  };
}

// Write shape (POST/PUT responses): fewer fields. No disputeReason, no createdAt. A Reversal adds
// reversalOfDisbursementId.
function writeView(record: MockDisbursement) {
  return {
    disbursementId: record.disbursementId,
    farmerId: record.farmerId,
    initiatingStaffId: record.initiatingStaffId,
    method: record.method,
    amount: record.amount,
    date: record.date,
    frequencyContext: record.frequencyContext,
    status: record.status,
    ...(record.reversalOfDisbursementId ? { reversalOfDisbursementId: record.reversalOfDisbursementId } : {}),
  };
}

export const handlers = [
  ...createAggregateHandlers(aggregatorGuard),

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

  http.post("*/api/v1/auth/portal/login", async ({ request }) => {
    const body = (await request.json().catch(() => null)) as
      | { mobileNumber?: unknown; password?: unknown }
      | null;
    if (
      !body ||
      !isText(body.mobileNumber) ||
      !isText(body.password) ||
      !/^\S{1,20}$/u.test(body.mobileNumber) ||
      body.password.trim() === "" ||
      byteLength(body.password) > 72
    ) {
      return invalid();
    }
    const farmer = DEMO_PORTAL_FARMERS.find((candidate) => candidate.mobileNumber === body.mobileNumber);
    if (!farmer || farmer.password === null || farmer.password !== body.password) {
      return fail(401, PORTAL_LOGIN_FAILURE);
    }
    return ok({
      token: farmer.token,
      tokenType: "Bearer",
      expiresAt: new Date(Date.now() + MOCK_SESSION_MS).toISOString(),
      role: "FARMER",
    });
  }),

  // Farmer Portal dashboard. Only mock-farmer-token-1 has history; any other portal token gets zeros.
  http.get("*/api/v1/portal/dashboard", ({ request }) => {
    const caller = portalGuard(request);
    if (caller instanceof Response) return caller;
    const months = new URL(request.url).searchParams.get("months");
    if (months !== null && !/^(?:[1-9]|1\d|2[0-4])$/.test(months)) return invalid();
    return ok(caller.mobileNumber === "0771000001" ? DASHBOARD_WITH_HISTORY : DASHBOARD_EMPTY);
  }),

  // Farmer Portal receipts and Inquiries: each Farmer only ever receives their own store.
  http.get("*/api/v1/portal/receipts", ({ request }) => {
    const caller = portalGuard(request);
    if (caller instanceof Response) return caller;
    const window = strictPaging(request);
    if (window === null) return invalid();
    return pagedWindow(db.portalReceipts[caller.mobileNumber] ?? [], window);
  }),

  http.get("*/api/v1/portal/inquiries", ({ request }) => {
    const caller = portalGuard(request);
    if (caller instanceof Response) return caller;
    const window = strictPaging(request);
    if (window === null) return invalid();
    return pagedWindow(db.portalInquiries[caller.mobileNumber] ?? [], window);
  }),

  // Body must be exactly { inquiryText } (trimmed 1..1000). NO duplicate protection, like the backend (TBD-36).
  // db.dropNextResponse: the Inquiry is saved, then the connection drops (a test of the unknown outcome).
  http.post("*/api/v1/inquiries", async ({ request }) => {
    const caller = portalGuard(request);
    if (caller instanceof Response) return caller;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return invalid();
    if (Object.keys(body).length !== 1 || !("inquiryText" in body)) return invalid();
    if (!isText(body.inquiryText) || body.inquiryText.trim() === "") return fail(400, "Inquiry text is required");
    const text = body.inquiryText.trim();
    if (text.length > 1000) return invalid();
    const inquiry = {
      inquiryId: crypto.randomUUID(),
      farmerId: "mock-portal-farmer-1",
      collectionCenterId: MOCK_CENTER.collectionCenterId,
      inquiryText: text,
      submissionTimestamp: new Date().toISOString().slice(0, 19),
      status: "OPEN",
      replyText: null,
      replyTimestamp: null,
    };
    db.portalInquiries[caller.mobileNumber] = [inquiry, ...(db.portalInquiries[caller.mobileNumber] ?? [])];
    if (db.dropNextResponse) {
      db.dropNextResponse = false;
      return HttpResponse.error();
    }
    return ok(inquiry, null, 201);
  }),

  // ---- Collection Centers and Staff/Admin accounts (SRS §4.3.4, implemented in the backend) ----

  http.get("*/api/v1/collection-centers", ({ request }) => {
    if (!callerOf(request)) return unauthorized();
    return ok([{ ...MOCK_CENTER, disbursementFrequency: db.disbursementFrequency }], { total: 1, page: 1, limit: 20, totalPages: 1 });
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
    return ok({ collectionCenterId: `mock-center-${db.staff.length + 100}`, name, region, disbursementFrequency: "MONTHLY" }, null, 201);
  }),

  http.get("*/api/v1/collection-centers/:id", ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    return params.id === MOCK_CENTER.collectionCenterId
      ? ok({ ...MOCK_CENTER, disbursementFrequency: db.disbursementFrequency })
      : notFound();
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
      sort !== "createdAt" || // mobile numbers are encrypted: the real backend answers 400 to any other sort
      (order !== "asc" && order !== "desc")
    ) {
      return invalid();
    }
    const direction = order === "desc" ? -1 : 1;
    const matching = db.farmers
      .filter((farmer) => search === "" || canonicalMobile(farmer.mobileNumber) === canonicalMobile(search))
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

  // ---- Disbursements. These mocks mirror the real backend contract. ----
  // Pricing and Ledger logic live ONLY in the backend. These mocks never compute a balance, never
  // compare an amount to a balance and never change a balance. The only "business" switches:
  //   amount 999999 -> 409 over-balance (Invariant 4), no record is created;
  //   amount 888888 -> LOST RESPONSE: the record is created and stored under the Idempotency-Key,
  //                    but the connection drops. A retry with the SAME key returns it (200).
  // Reads return more fields than writes (reversedByDisbursementId, disputeReason, createdAt).
  // A Reversal ignores the Idempotency-Key: a second one is 409.

  // Balance read. A fixed constant.
  http.get("*/api/v1/farmers/:id/ledger", ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    const farmer = db.farmers.find((f) => f.farmerId === params.id);
    return farmer ? ok({ farmerId: farmer.farmerId, balance: MOCK_BALANCE }) : notFound();
  }),

  // List, newest first, scoped by the JWT.
  http.get("*/api/v1/disbursements", ({ request }) => {
    if (!callerOf(request)) return unauthorized();
    const params = new URL(request.url).searchParams;
    const status = params.get("status");
    const farmerId = params.get("farmerId");
    const matching = db.disbursements
      .filter((d) => (!status || d.status === status) && (!farmerId || d.farmerId === farmerId))
      .sort((a, b) =>
        a.createdAt === b.createdAt
          ? b.disbursementId.localeCompare(a.disbursementId)
          : a.createdAt < b.createdAt
            ? 1
            : -1,
      );
    const { data, meta } = paged(matching, params);
    return ok(data.map(readView), meta);
  }),

  // One record.
  http.get("*/api/v1/disbursements/:id", ({ request, params }) => {
    if (!callerOf(request)) return unauthorized();
    const record = db.disbursements.find((d) => d.disbursementId === params.id);
    return record ? ok(readView(record)) : notFound();
  }),

  // Audit history. Admin only (Staff 403), limit <= 100. A Reversal id resolves to its original.
  // SUBSEQUENT_DISBURSEMENT = same Farmer, not a Reversal, created at or after the Reversal
  // (a heuristic, TBD-31).
  http.get("*/api/v1/disbursements/:id/history", ({ request, params }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    const search = new URL(request.url).searchParams;
    const limit = Number(search.get("limit") ?? "20");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return invalid();
    const found = db.disbursements.find((d) => d.disbursementId === params.id);
    if (!found) return notFound();
    const original = found.reversalOfDisbursementId
      ? db.disbursements.find((d) => d.disbursementId === found.reversalOfDisbursementId)
      : found;
    if (!original) return notFound();
    const reversal = db.disbursements.find((d) => d.reversalOfDisbursementId === original.disbursementId);
    const entry = (role: string, d: MockDisbursement) => ({
      role,
      ...writeView(d),
      disputeReason: d.disputeReason,
      reversalOfDisbursementId: d.reversalOfDisbursementId,
    });
    const entries = [entry("ORIGINAL", original)];
    if (reversal) {
      entries.push(entry("REVERSAL", reversal));
      for (const d of db.disbursements) {
        if (d.farmerId === original.farmerId && !d.reversalOfDisbursementId && d.createdAt >= reversal.createdAt) {
          entries.push(entry("SUBSEQUENT_DISBURSEMENT", d));
        }
      }
    }
    const { data, meta } = paged(entries, search);
    return ok(data, meta);
  }),

  // Create. Admin only (DISB.1). Missing Idempotency-Key -> 400.
  http.post("*/api/v1/disbursements", async ({ request }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    const key = request.headers.get("Idempotency-Key");
    if (!key) return fail(400, "Idempotency-Key header is required");
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return invalid();

    const fingerprint = JSON.stringify([
      body.farmerId,
      body.method,
      body.amount,
      body.date,
      body.frequencyContext,
    ]);
    const earlier = db.idempotency.get(key);
    if (earlier) {
      if (earlier.fingerprint !== fingerprint) {
        return fail(409, "Idempotency-Key was already used with a different request");
      }
      const replay = db.disbursements.find((d) => d.disbursementId === earlier.disbursementId);
      return ok(replay ? writeView(replay) : replay, null, 200);
    }

    const farmer = db.farmers.find((f) => f.farmerId === body.farmerId);
    if (!farmer) return fail(404, "Farmer not found");
    if (body.method !== "BANK" && body.method !== "CASH") return invalid();
    if (body.method === "BANK" && farmer.accountNumber === null) {
      return fail(400, "Farmer is not eligible for Bank Disbursement");
    }
    if (
      typeof body.amount !== "number" ||
      !(body.amount > 0) ||
      !isText(body.date) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      body.frequencyContext !== db.disbursementFrequency
    ) {
      return invalid();
    }
    // Magic amount: over-balance. The mock does not know any balance.
    if (String(body.amount) === OVER_BALANCE_AMOUNT) {
      return fail(409, "Disbursement amount exceeds available Ledger balance");
    }

    const now = new Date().toISOString();
    db.createdCount += 1;
    const record: MockDisbursement = {
      disbursementId: `${String(db.createdCount + 100).padStart(8, "c")}-0000-4000-a000-000000000000`,
      farmerId: farmer.farmerId,
      method: body.method,
      amount: body.amount,
      status: "INITIATED",
      initiatingStaffId: "staff-1",
      date: body.date,
      frequencyContext: db.disbursementFrequency,
      disputeReason: null,
      reversalOfDisbursementId: null,
      createdAt: now,
      updatedAt: now,
    };
    db.disbursements.push(record);
    db.idempotency.set(key, { fingerprint, disbursementId: record.disbursementId });
    if (db.dropNextResponse || String(body.amount) === LOST_RESPONSE_AMOUNT) {
      db.dropNextResponse = false;
      return HttpResponse.error();
    }
    return ok(writeView(record), null, 201);
  }),

  // PUT .../proof-of-payment. Admin only. multipart `proofFile`. Oversize (> 5 MB) is 400 here;
  // 413 only comes from a proxy.
  http.put("*/api/v1/disbursements/:id/proof-of-payment", async ({ request, params }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    const record = db.disbursements.find((d) => d.disbursementId === params.id);
    if (!record) return notFound();
    const form = await request.formData().catch(() => null);
    const fileProblem = form ? await checkUpload(form.get("proofFile")) : "missing";
    if (fileProblem === "too-large") return fail(400, "The Proof of Payment file is larger than 5 MB");
    if (fileProblem) return fail(400, "A valid Proof of Payment file (PDF or image) is required");
    if (record.status !== "INITIATED") {
      return fail(409, "Disbursement is not in a state that accepts Proof of Payment");
    }
    // The server goes INITIATED, PROOF_UPLOADED, CONFIRMED in one call. The Ledger is not simulated.
    record.status = "CONFIRMED";
    record.updatedAt = new Date().toISOString();
    return ok(writeView(record));
  }),

  // Flag a CONFIRMED record. 400 bad reason, 409 not flaggable.
  http.post("*/api/v1/disbursements/:id/flag", async ({ request, params }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    const record = db.disbursements.find((d) => d.disbursementId === params.id);
    if (!record) return notFound();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const reason = isText(body?.reason) ? body.reason.trim() : "";
    if (reason === "" || reason.length > 500) return invalid();
    if (record.status !== "CONFIRMED") return fail(409, "Only a CONFIRMED Disbursement can be flagged");
    record.status = "DISPUTED";
    record.disputeReason = reason;
    record.updatedAt = new Date().toISOString();
    return ok(writeView(record));
  }),

  // POST .../reversal. Admin only. multipart. Bad reason/file or not flagged -> 400. A second
  // Reversal for the same original is 409. The Idempotency-Key is IGNORED (no replay): a repeat
  // after success is a 409.
  http.post("*/api/v1/disbursements/:id/reversal", async ({ request, params }) => {
    const caller = callerOf(request);
    if (!caller) return unauthorized();
    if (caller !== "ADMIN") return forbidden();
    const original = db.disbursements.find((d) => d.disbursementId === params.id);
    if (!original) return notFound();
    const form = await request.formData().catch(() => null);
    const reasonPart = form?.get("reason");
    const reason = isText(reasonPart) ? reasonPart.trim() : "";
    const fileProblem = form ? await checkUpload(form.get("justificationFile")) : "missing";

    if (reason === "" || reason.length > 500 || fileProblem) {
      return fail(400, "A justification file and a reason are required");
    }
    if (original.status !== "DISPUTED" && original.status !== "FLAGGED") {
      return fail(400, "Disbursement must be flagged before a Reversal can be created");
    }
    if (db.disbursements.some((d) => d.reversalOfDisbursementId === original.disbursementId)) {
      return fail(409, "A Reversal already exists for this Disbursement");
    }
    const now = new Date().toISOString();
    db.createdCount += 1;
    const reversal: MockDisbursement = {
      ...original,
      disbursementId: `${String(db.createdCount + 100).padStart(8, "d")}-0000-4000-b000-000000000000`,
      status: "CONFIRMED",
      disputeReason: null,
      reversalOfDisbursementId: original.disbursementId,
      createdAt: now,
      updatedAt: now,
    };
    db.disbursements.push(reversal);
    if (db.dropNextResponse) {
      db.dropNextResponse = false;
      return HttpResponse.error();
    }
    return ok(writeView(reversal), null, 201);
  }),
];
