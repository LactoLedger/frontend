export type SessionPhase = 'valid' | 'limited' | 'ended'

export interface SessionPhaseInput {
  now: number
  /** Epoch milliseconds. */
  expiresAt: number
  online: boolean
  graceMs: number
}

// valid:   now < expiresAt
// limited: expired, offline and still inside the grace window (record Intakes only)
// ended:   expired and online, or beyond the grace window
// Pure and total; a NaN expiresAt is treated as already expired (fail closed).
export function sessionPhase({ now, expiresAt, online, graceMs }: SessionPhaseInput): SessionPhase {
  if (now < expiresAt) return 'valid'
  if (!online) {
    if (now < expiresAt + graceMs) return 'limited'
  }
  return 'ended'
}
