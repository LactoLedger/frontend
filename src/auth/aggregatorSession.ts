// Aggregator Management session store: IN MEMORY ONLY (REQ-FUNC-AUTH.4).
// No localStorage, sessionStorage, IndexedDB or cookie. The aggregate figures are business-sensitive,
// the Service Worker never needs the token, and nothing stays on the device. The cost is a new
// sign-in after a page reload (trade-off accepted; see docs/frontend-security-notes.md).
export interface AggregatorSession {
  token: string
  expiresAt: string // ISO-8601 UTC
}

export interface AggregatorSessionState {
  session: AggregatorSession | null
  /** True when the previous session ended by expiry or a 401. */
  expired: boolean
}

let state: AggregatorSessionState = { session: null, expired: false }
const listeners = new Set<() => void>()

function publish(next: AggregatorSessionState): void {
  state = next
  for (const listener of [...listeners]) listener()
}

// A new object per change, so useSyncExternalStore sees a stable snapshot between changes.
export function getAggregatorSessionState(): AggregatorSessionState {
  return state
}

export function getAggregatorToken(): string | null {
  return state.session?.token ?? null
}

export function setAggregatorSession(session: AggregatorSession): void {
  publish({ session, expired: false })
}

export function clearAggregatorSession(expired = false): void {
  publish({ session: null, expired })
}

export function subscribeAggregatorSession(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
