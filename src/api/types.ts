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
