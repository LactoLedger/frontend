import { isApiError } from "../../api/errors";

// What a failed WRITE tells us about the server state.
// - rejected: the server answered with a 4xx (other than 401): nothing was changed.
// - unauthorized: 401, the session is gone; the auth layer handles the redirect.
// - unknown: network error, timeout, 5xx or an unreadable reply: the server MAY have committed.
// After 'unknown' on a NON-idempotent write the UI must reload the server state and tell the Admin
// to check before trying again. Idempotent writes (Idempotency-Key) may be retried with the SAME key.
export type WriteOutcome = "rejected" | "unauthorized" | "unknown";

export function classifyWriteError(error: unknown): WriteOutcome {
  if (!isApiError(error)) return "unknown";
  if (error.kind !== "http" || error.status === undefined) return "unknown";
  if (error.status === 401) return "unauthorized";
  if (error.status >= 400 && error.status < 500) return "rejected";
  return "unknown";
}
