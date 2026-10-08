// Every request is aborted after this long and reported as a network error. A timeout after the
// server committed is safe for Intakes because every retry reuses the Idempotency-Key.
export const DEFAULT_REQUEST_TIMEOUT_MS = 30000;
