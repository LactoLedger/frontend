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

export const db: {
  farmers: MockFarmer[];
  staff: MockStaff[];
  inquiries: MockInquiry[];
  disbursements: MockDisbursement[];
  /** Idempotency-Key -> what it created, so a replay returns the original record. */
  idempotency: Map<string, { fingerprint: string; disbursementId: string }>;
  /** How many Disbursement/Reversal records were created through the API (tests assert "exactly one"). */
  createdCount: number;
  /** Tests/dev: the NEXT create (Disbursement or Reversal) is saved, then the connection drops. */
  dropNextResponse: boolean;
} = {
  farmers: [],
  staff: [],
  inquiries: [],
  disbursements: [],
  idempotency: new Map(),
  createdCount: 0,
  dropNextResponse: false,
};

export function resetMockDb(): void {
  db.farmers = seedFarmers();
  db.staff = seedStaff();
  db.inquiries = seedInquiries(db.farmers);
  db.disbursements = seedDisbursements(db.farmers);
  db.idempotency = new Map();
  db.createdCount = 0;
  db.dropNextResponse = false;
}

resetMockDb();

export const registrationComplete = (farmer: MockFarmer) => farmer.consentSignatureCaptured;
