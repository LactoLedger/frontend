export interface PageMeta {
  total: number
  page: number
  limit: number
  totalPages: number
}

// Standard Response Envelope (SRS §4.3.2). Older SRS tables show a two-field error body, so every field but `success` is optional.
export interface Envelope<T> {
  success: boolean
  data?: T | null
  error?: string | null
  meta?: PageMeta | null
}

// Staff/Admin roles (SRS §4.3.1). Other strings are tolerated and treated as "not Staff/Admin".
export type StaffRole = 'COLLECTION_CENTER_STAFF' | 'COLLECTION_CENTER_ADMIN'

export interface LoginData {
  token: string
  tokenType: 'Bearer'
  expiresAt: string // ISO-8601 UTC
  role: string
}

export interface CollectionCenter {
  collectionCenterId: string
  name: string
  region: string
  /** Optional: a cached session may predate this field. */
  disbursementFrequency?: FrequencyContext
}

export type PhoneType = 'FEATURE_PHONE' | 'SMARTPHONE'

export interface FarmerListItem {
  farmerId: string
  mobileNumber: string
  phoneType: string
  registrationComplete: boolean
  bankDisbursementEligible: boolean
  createdAt: string | null
}

// POST /farmers and POST /farmers/:id/consent. The consent time is set by the SERVER only (PDPA.2).
export interface FarmerRecord {
  farmerId: string
  collectionCenterId?: string
  mobileNumber: string
  phoneType?: string
  consentSignatureCaptured?: boolean
  consentTimestamp?: string | null // ISO-8601 UTC
  registrationComplete: boolean
}

// GET /farmers/:id. Never contains any account number, masked or not.
export interface FarmerDetail extends FarmerRecord {
  phoneType: string
  contactDetails?: string | null
  bankName?: string | null
  accountHolderName?: string | null
  bankDisbursementEligible?: boolean
  farmerPortalEligible?: boolean
}

export interface NewFarmerBody {
  mobileNumber: string
  phoneType: PhoneType
  contactDetails?: string
}

export interface BankDetailsBody {
  bankName: string
  accountNumber: string
  accountHolderName: string
}

// The full account number is NEVER returned.
export interface BankDetailsResult {
  farmerId: string
  bankName: string
  maskedAccountNumber: string
  accountHolderName: string
  bankDisbursementEligible: boolean
}

export interface PhoneTypeResult {
  farmerId: string
  phoneType: string
  farmerPortalEligible: boolean
}

export interface NewCollectionCenterBody {
  name: string
  region: string
}

export type StaffAccountRole = 'STAFF' | 'ADMIN'

export interface StaffAccount {
  staffId: string
  username: string
  role: string
  collectionCenterId?: string
}

export interface NewStaffAccountBody {
  username: string
  password: string
  role: StaffAccountRole
}

// SRS 4.3.4 Inquiry record (backend InquiryController built). `status` values are TBD-17: never used for logic.
export interface Inquiry {
  inquiryId: string
  farmerId: string
  collectionCenterId?: string
  inquiryText: string
  submissionTimestamp: string
  status?: string // TBD-17: values undecided, never used for logic
  replyText?: string | null
  replyTimestamp?: string | null
}

// Decimals are JSON numbers built from a validated decimal string (see features/intake/intakeValidation).
export interface IntakeRequest {
  farmerId: string
  collectionCenterId: string
  volumeLiters: number
  lr: number
  fatPercent: number
}

// Wire format of the computed fields is unconfirmed (number or string): render exactly as received.
export interface IntakeRecord {
  nf: number | string
  snf: number | string
  payoutAmount: number | string
  [field: string]: unknown
}

// ---- Disbursements (Stage 5). SRS-defined bodies; the record shape beyond the first five fields is
// ASSUMED (names follow SRS B.6 in camelCase). See docs/api-assumptions.md. ----

export type DisbursementMethod = 'BANK' | 'CASH'
export type FrequencyContext = 'WEEKLY' | 'MONTHLY'

// Server statuses. The enum has both DISPUTED and FLAGGED (SRS B.6); other strings are tolerated.
export type DisbursementStatusValue =
  | 'INITIATED'
  | 'PROOF_UPLOADED'
  | 'CONFIRMED'
  | 'DISPUTED'
  | 'FLAGGED'

// POST /api/v1/disbursements. `amount` is a JSON number built from a validated decimal string in ONE
// place (toDisbursementRequest). The client never computes with it.
export interface DisbursementRequest {
  farmerId: string
  method: DisbursementMethod
  amount: number
  date: string // ISO 8601 date, YYYY-MM-DD
  frequencyContext: FrequencyContext
}

// `amount` may arrive as a number or a string: render with String(value), never compute with it.
export interface Disbursement {
  disbursementId: string
  farmerId: string
  method: string
  amount: number | string
  status: string
  initiatingStaffId?: string
  date?: string
  frequencyContext?: string
  disputeReason?: string | null
  reversalOfDisbursementId?: string | null
  reversedByDisbursementId?: string | null
  createdAt?: string // UTC, no zone suffix: read it with toUtcIso
  updatedAt?: string
}

// One entry of GET /disbursements/:id/history (Admin only).
export interface DisbursementHistoryEntry {
  role: 'ORIGINAL' | 'REVERSAL' | 'SUBSEQUENT_DISBURSEMENT'
  disbursementId: string
  farmerId: string
  initiatingStaffId?: string
  method: string
  amount: number | string
  date?: string
  frequencyContext?: string
  status: string
  disputeReason?: string | null
  reversalOfDisbursementId?: string | null
}

// ASSUMED: GET /api/v1/farmers/:farmerId/ledger. Display only.
export interface FarmerBalance {
  farmerId: string
  balance: number | string
}
