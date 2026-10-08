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

// ASSUMED contract (not in the SRS, backend controller not built), see docs/api-assumptions.md.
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
