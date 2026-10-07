export interface PageMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Standard Response Envelope (SRS §4.3.2). Older SRS tables show a two-field error body, so every field but `success` is optional.
export interface Envelope<T> {
  success: boolean;
  data?: T | null;
  error?: string | null;
  meta?: PageMeta | null;
}

// Staff/Admin roles (SRS §4.3.1). Other strings are tolerated and treated as "not Staff/Admin".
export type StaffRole = "COLLECTION_CENTER_STAFF" | "COLLECTION_CENTER_ADMIN";

export interface LoginData {
  token: string;
  tokenType: "Bearer";
  expiresAt: string; // ISO-8601 UTC
  role: string;
}

export interface CollectionCenter {
  collectionCenterId: string;
  name: string;
  region: string;
}

export interface FarmerListItem {
  farmerId: string
  mobileNumber: string
  phoneType: string
  registrationComplete: boolean
  bankDisbursementEligible: boolean
  createdAt: string | null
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
