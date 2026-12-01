// In-memory store behind the mock handlers. Reset between tests with resetMockDb().
// Mocks never compute pricing. Bank account numbers live in a private field that no
// response ever contains in full.

export const MOCK_CENTER = {
  collectionCenterId: "mock-center-1",
  name: "Demo Collection Center",
  region: "Central",
};

export interface MockFarmer {
  farmerId: string;
  mobileNumber: string;
  phoneType: "FEATURE_PHONE" | "SMARTPHONE";
  contactDetails: string | null;
  consentSignatureCaptured: boolean;
  consentTimestamp: string | null;
  bankName: string | null;
  accountHolderName: string | null;
  /** Never returned by any handler. */
  accountNumber: string | null;
  createdAt: string | null;
}

export interface MockStaff {
  staffId: string;
  username: string;
  role: "STAFF" | "ADMIN";
  collectionCenterId: string;
}

export interface MockInquiry {
  inquiryId: string;
  farmerId: string;
  collectionCenterId: string;
  inquiryText: string;
  submissionTimestamp: string;
  status: string;
  replyText: string | null;
  replyTimestamp: string | null;
}

// ASSUMED record shape (SRS B.6 in camelCase). Amounts are fixed fake values: mocks never compute.
export interface MockDisbursement {
  disbursementId: string;
  farmerId: string;
  method: "BANK" | "CASH";
  amount: number | string;
  status: string;
  initiatingStaffId: string;
  date: string;
  frequencyContext: "WEEKLY" | "MONTHLY";
  disputeReason: string | null;
  reversalOfDisbursementId: string | null;
  createdAt: string;
  updatedAt: string;
}

// About 25 fake Farmers. Mobile numbers share prefixes so "contains" search matters.
// Every 7th Farmer (starting at 3) has no consent recorded.
export function seedFarmers(): MockFarmer[] {
  return Array.from({ length: 25 }, (_, i) => {
    const consent = i % 7 !== 3;
    return {
      farmerId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
      mobileNumber: i < 15 ? `077123${String(4000 + i * 7)}` : `071234${String(5000 + i * 13)}`,
      phoneType: i % 2 === 0 ? "FEATURE_PHONE" : "SMARTPHONE",
      contactDetails: null,
      consentSignatureCaptured: consent,
      consentTimestamp: consent ? "2026-01-15T08:00:00Z" : null,
      bankName: null,
      accountHolderName: null,
      accountNumber: null,
      createdAt: i % 5 === 0 ? null : `2026-01-${String(10 + (i % 15)).padStart(2, "0")}T08:00:00Z`,
    };
  });
}

function seedStaff(): MockStaff[] {
  return [
    { staffId: "staff-1", username: "demo-admin", role: "ADMIN", collectionCenterId: MOCK_CENTER.collectionCenterId },
    { staffId: "staff-2", username: "demo-staff", role: "STAFF", collectionCenterId: MOCK_CENTER.collectionCenterId },
  ];
}

// ASSUMED (the Inquiry list endpoint is not in the SRS). Statuses are TBD-17: values are not used.
function seedInquiries(farmers: MockFarmer[]): MockInquiry[] {
  const texts = [
    "When will the milk price be paid this month?",
    "My last payment is not in my account.",
    "Can I change my bank?",
    "Why was the volume lower than I brought?",
    "Please call me back.",
  ];
  return texts.map((inquiryText, i) => ({
    inquiryId: `inquiry-${i + 1}`,
    farmerId: farmers[i * 2 + 1].farmerId,
    collectionCenterId: MOCK_CENTER.collectionCenterId,
    inquiryText,
    submissionTimestamp: new Date(Date.UTC(2026, 0, 20 + i, 9, 0, 0)).toISOString(),
    status: i < 2 ? "REPLIED" : "SUBMITTED",
    replyText: i < 2 ? "We will check and call you." : null,
    replyTimestamp: i < 2 ? new Date(Date.UTC(2026, 0, 21 + i, 9, 0, 0)).toISOString() : null,
  }));
}

// IDs differ in their first 8 characters because the UI shows only that short form.
export const disbursementId = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-9000-000000000000`;

// ASSUMED (the Disbursement list endpoint is not in the SRS). One record in every status plus one
// Reversal pair (7 reverses 6). Ledger effects are never simulated.
function seedDisbursements(farmers: MockFarmer[]): MockDisbursement[] {
  const base = (
    n: number,
    farmerIndex: number,
    amount: number | string,
    status: string,
    extra: Partial<MockDisbursement> = {},
  ): MockDisbursement => ({
    disbursementId: disbursementId(n),
    farmerId: farmers[farmerIndex].farmerId,
    method: "CASH",
    amount,
    status,
    initiatingStaffId: "staff-1",
    date: `2026-02-${String(n + 9).padStart(2, "0")}`,
    frequencyContext: n % 2 === 0 ? "WEEKLY" : "MONTHLY",
    disputeReason: null,
    reversalOfDisbursementId: null,
    createdAt: new Date(Date.UTC(2026, 1, 9 + n, 10, 0, 0)).toISOString(),
    updatedAt: new Date(Date.UTC(2026, 1, 9 + n, 10, 0, 0)).toISOString(),
    ...extra,
  });
  return [
    base(1, 1, "800.50", "INITIATED"),
    base(2, 2, 450, "PROOF_UPLOADED"),
    base(3, 0, "1500.00", "CONFIRMED"),
    base(4, 4, 2500, "DISPUTED", { disputeReason: "Paid the wrong Farmer." }),
    base(5, 5, "300.00", "FLAGGED", { disputeReason: "Amount typed wrongly." }),
    base(6, 6, 1200, "DISPUTED", { disputeReason: "Duplicate payment.", method: "BANK" }),
    base(7, 6, 1200, "CONFIRMED", { reversalOfDisbursementId: disbursementId(6), method: "BANK" }),
  ];
}

// Farmer Portal data, keyed by the demo Farmer's mobile number. Fixed fake values: the mock never
// computes anything about receipts or balances. JSON NUMBERS like the real backend (12.5, not "12.50").
export interface MockReceipt {
  intakeId: string;
  volumeLiters: number;
  lrClr: number;
  fatPercent: number;
  snfPercent: number;
  accumulatedLedgerBalance: number;
  deliveryTimestamp: string; // zone-less like the backend LocalDateTime, except one with "Z"
}

const RECEIPT_VOLUMES = [12.5, 11, 8.25, 15, 9.75, 10.5, 13];
const RECEIPT_LRS = [28.5, 29, 30.25, 28];
const RECEIPT_FATS = [4.2, 4, 4.35, 3.9, 4.1];
const RECEIPT_SNFS = [8.5, 8.4, 8.65, 8];
const RECEIPT_BALANCES = [12345.5, 12000, 11650.25, 11200, 10875.75, 10500];
const RECEIPT_TIMES = ["06:52:12", "17:05:40", "06:48:03", "17:11:27"];

// 43 receipts: more than two pages of 20 plus 3. Newest first.
function seedReceipts(): MockReceipt[] {
  return Array.from({ length: 43 }, (_unused, i) => ({
    intakeId: `mock-intake-${i}`,
    volumeLiters: RECEIPT_VOLUMES[i % RECEIPT_VOLUMES.length],
    lrClr: RECEIPT_LRS[i % RECEIPT_LRS.length],
    fatPercent: RECEIPT_FATS[i % RECEIPT_FATS.length],
    snfPercent: RECEIPT_SNFS[i % RECEIPT_SNFS.length],
    accumulatedLedgerBalance: RECEIPT_BALANCES[i % RECEIPT_BALANCES.length],
    deliveryTimestamp:
      i === 3
        ? "2026-07-27T06:52:12Z"
        : `${i < 28 ? "2026-07" : "2026-06"}-${String(28 - (i % 28)).padStart(2, "0")}T${RECEIPT_TIMES[i % RECEIPT_TIMES.length]}`,
  }));
}

// The Farmer's own list carries farmerId and collectionCenterId; the UI never renders them.
function seedPortalInquiries(): MockInquiry[] {
  return [
    {
      inquiryId: "mock-portal-inquiry-2",
      farmerId: "mock-portal-farmer-1",
      collectionCenterId: MOCK_CENTER.collectionCenterId,
      inquiryText: "Why was my balance lower last week?",
      submissionTimestamp: "2026-07-29T09:15:00",
      status: "OPEN",
      replyText: null,
      replyTimestamp: null,
    },
    {
      inquiryId: "mock-portal-inquiry-1",
      farmerId: "mock-portal-farmer-1",
      collectionCenterId: MOCK_CENTER.collectionCenterId,
      inquiryText: "Please check my receipt from 20 July.",
      submissionTimestamp: "2026-07-21T08:00:00",
      status: "REPLIED",
      replyText: "We checked it.\nThe receipt is correct.",
      replyTimestamp: "2026-07-22T10:30:00Z",
    },
  ];
}

export const db: {
  farmers: MockFarmer[];
  staff: MockStaff[];
  inquiries: MockInquiry[];
  disbursements: MockDisbursement[];
  portalReceipts: Record<string, MockReceipt[]>;
  portalInquiries: Record<string, MockInquiry[]>;
  /** Idempotency-Key -> what it created, so a replay returns the original record. */
  idempotency: Map<string, { fingerprint: string; disbursementId: string }>;
  /** How many Disbursement/Reversal records were created through the API (tests assert "exactly one"). */
  createdCount: number;
  /** Tests/dev: the NEXT create (Disbursement or Reversal) is saved, then the connection drops. */
  dropNextResponse: boolean;
  /** Tests/dev: the NEXT valid aggregate GET answers with this status (e.g. 500), then it resets. */
  failNextAggregate: number | null;
  /** The Collection Center's configured cadence (REQ-FUNC-DISB.11). */
  disbursementFrequency: "WEEKLY" | "MONTHLY";
} = {
  farmers: [],
  staff: [],
  inquiries: [],
  disbursements: [],
  portalReceipts: {},
  portalInquiries: {},
  idempotency: new Map(),
  createdCount: 0,
  dropNextResponse: false,
  failNextAggregate: null,
  disbursementFrequency: "WEEKLY",
};

export function resetMockDb(): void {
  db.farmers = seedFarmers();
  db.staff = seedStaff();
  db.inquiries = seedInquiries(db.farmers);
  db.disbursements = seedDisbursements(db.farmers);
  db.portalReceipts = { "0771000001": seedReceipts(), "0771000002": [] };
  db.portalInquiries = { "0771000001": seedPortalInquiries(), "0771000002": [] };
  db.idempotency = new Map();
  db.createdCount = 0;
  db.dropNextResponse = false;
  db.failNextAggregate = null;
  db.disbursementFrequency = "WEEKLY";
}

resetMockDb();

export const registrationComplete = (farmer: MockFarmer) => farmer.consentSignatureCaptured;
