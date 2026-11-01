import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { portalLogin } from '../api/authApi'
import { createApiError } from '../api/errors'
import { PortalAuthContext } from './portalAuthContext'
import type { PortalAuthContextValue } from './portalAuthContext'
import {
  clearPortalSession,
  getPortalSessionState,
  setPortalSession,
  subscribePortalSession,
} from './portalSession'
import { isFarmerRole } from './roles'

const MAX_TIMEOUT_MS = 2 ** 31 - 1

// Separate from the Staff AuthProvider: it never reads or writes its state or tokenStore.
// Online-only: no restore on startup and no offline grace (the token is in memory, D1).
export default function PortalAuthProvider({ children }: { children: ReactNode }) {
  const { session, expired } = useSyncExternalStore(
    subscribePortalSession,
    getPortalSessionState,
    getPortalSessionState,
  )

  // The session ends at expiresAt (TBD-06: the lifetime is whatever the server says).
  const expiresAt = session?.expiresAt ?? null
  useEffect(() => {
    if (!expiresAt) return
    const expiry = Date.parse(expiresAt)
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = expiry - Date.now()
      if (!(remaining > 0)) {
        clearPortalSession(true)
        return
      }
      timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT_MS))
    }
    schedule()
    return () => clearTimeout(timer)
  }, [expiresAt])

  const login = useCallback(async (mobileNumber: string, password: string) => {
    const data = await portalLogin(mobileNumber, password)
    // UX check only. Keep nothing and fail with a generic error (no role is named).
    if (!isFarmerRole(data.role)) throw createApiError('http', 401)
    setPortalSession({ token: data.token, expiresAt: data.expiresAt })
  }, [])

  const logout = useCallback(() => clearPortalSession(false), [])

  const value = useMemo<PortalAuthContextValue>(
    () => ({
      status: session ? 'authenticated' : 'anonymous',
      role: session ? 'FARMER' : null,
      expired,
      login,
      logout,
    }),
    [session, expired, login, logout],
  )

  return <PortalAuthContext.Provider value={value}>{children}</PortalAuthContext.Provider>
}
