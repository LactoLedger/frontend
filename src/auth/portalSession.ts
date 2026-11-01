// Farmer Portal Session store: IN MEMORY ONLY (decision D1).
// No localStorage, sessionStorage, IndexedDB or cookie. The token lifetime is short (TBD-06), the
// Service Worker does not need it, and nothing stays on the Farmer's phone. The cost is a new
// sign-in after a page reload.
export interface PortalSession {
  token: string
  expiresAt: string // ISO-8601 UTC
}

export interface PortalSessionState {
  session: PortalSession | null
  /** True when the previous session ended by expiry or a 401. */
  expired: boolean
}

let state: PortalSessionState = { session: null, expired: false }
const listeners = new Set<() => void>()

function publish(next: PortalSessionState): void {
  state = next
  for (const listener of [...listeners]) listener()
}

// A new object per change, so useSyncExternalStore sees a stable snapshot between changes.
export function getPortalSessionState(): PortalSessionState {
  return state
}

export function getPortalToken(): string | null {
  return state.session?.token ?? null
}

export function setPortalSession(session: PortalSession): void {
  publish({ session, expired: false })
}

export function clearPortalSession(expired = false): void {
  publish({ session: null, expired })
}

export function subscribePortalSession(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
