// ASSUMPTION (related to TBD-06, token lifetime OPEN): how long after `expiresAt` an expired
// session may keep RECORDING Intakes offline ("limited" mode). It is a client convenience, not a
// replacement for a sensible backend token lifetime. Nothing is sent and nothing is read from the
// server during this window. See docs/open-contract-questions.md and docs/frontend-security-notes.md.
export const OFFLINE_GRACE_MS = 12 * 60 * 60 * 1000
