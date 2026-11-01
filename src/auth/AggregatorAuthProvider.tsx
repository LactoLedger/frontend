import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { aggregatorLogin } from '../api/authApi'
import { createApiError } from '../api/errors'
import { AggregatorAuthContext } from './aggregatorAuthContext'
import type { AggregatorAuthContextValue } from './aggregatorAuthContext'
import {
  clearAggregatorSession,
  getAggregatorSessionState,
  setAggregatorSession,
  subscribeAggregatorSession,
} from './aggregatorSession'
import { isAggregatorRole } from './roles'

const MAX_TIMEOUT_MS = 2 ** 31 - 1

// Separate from the Staff AuthProvider and the portal session: it never reads or writes their state
// or the tokenStore. Online-only: no restore on startup and no offline grace (the token is in memory).
export default function AggregatorAuthProvider({ children }: { children: ReactNode }) {
  const { session, expired } = useSyncExternalStore(
    subscribeAggregatorSession,
    getAggregatorSessionState,
    getAggregatorSessionState,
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
        clearAggregatorSession(true)
        return
      }
      timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT_MS))
    }
    schedule()
    return () => clearTimeout(timer)
  }, [expiresAt])

  const login = useCallback(async (username: string, password: string) => {
    const data = await aggregatorLogin(username, password)
    // UX check only. Keep nothing and fail with a generic error (no role is named).
    if (!isAggregatorRole(data.role)) throw createApiError('http', 401)
    setAggregatorSession({ token: data.token, expiresAt: data.expiresAt })
  }, [])

  const logout = useCallback(() => clearAggregatorSession(false), [])

  const value = useMemo<AggregatorAuthContextValue>(
    () => ({
      status: session ? 'authenticated' : 'anonymous',
      role: session ? 'AGGREGATOR_MANAGEMENT' : null,
      expired,
      login,
      logout,
    }),
    [session, expired, login, logout],
  )

  return <AggregatorAuthContext.Provider value={value}>{children}</AggregatorAuthContext.Provider>
}
