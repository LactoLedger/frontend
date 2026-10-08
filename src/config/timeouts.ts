// Every request is aborted after this long and reported as a network error. A timeout after the
// server committed is safe for Intakes because every retry reuses the Idempotency-Key.
export const DEFAULT_REQUEST_TIMEOUT_MS = 30000;

// Proof of Payment and Reversal justification uploads on slow mobile data (Stage 5). A timeout after
// the bytes were sent is an UNKNOWN outcome (see features/shared/writeOutcome.ts), never "failed".
export const UPLOAD_TIMEOUT_MS = 120000;
