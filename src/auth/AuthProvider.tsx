import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { getOwnCollectionCenter } from '../api/centersApi'
import { staffLogin } from '../api/authApi'
import { describeApiError } from '../api/errors'
import { onUnauthorized, setTokenGetter } from '../api/http'
import type { CollectionCenter } from '../api/types'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { AuthContext } from './authContext'
import type { AuthContextValue, AuthStatus } from './authContext'
import { createStorageError } from './authErrors'
import { runSessionEndCleanups } from './sessionCleanup'
import { tokenStore } from './tokenStore'

const MAX_TIMEOUT_MS = 2 ** 31 - 1

interface SessionState {
  status: AuthStatus
  role: string | null
  expiresAt: string | null
  center: CollectionCenter | null
  expired: boolean
  centerNotice: string | null
}

const INITIAL: SessionState = {
  status: 'loading',
  role: null,
  expiresAt: null,
  center: null,
  expired: false,
  centerNotice: null,
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(INITIAL)
  const online = useOnlineStatus()
  const centerInFlight = useRef(false)

  const endSession = useCallback(async (expired: boolean) => {
    setState({ ...INITIAL, status: 'anonymous', expired })
    try {
      await tokenStore.clearAuth()
    } catch {
      // Storage unavailable: the in-memory session is already gone.
    }
    await runSessionEndCleanups()
  }, [])

  // Restore on startup. No network call: works offline with the cached Collection Center.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      let stored: Awaited<ReturnType<typeof tokenStore.load>>
      try {
        stored = await tokenStore.load()
      } catch {
        // Never hang on "loading": a storage failure means no remembered session.
        if (!cancelled) setState({ ...INITIAL, status: 'anonymous' })
        return
      }
      if (cancelled) return
      const { session, center } = stored
      if (!session) {
        setState({ ...INITIAL, status: 'anonymous' })
      } else if (Date.parse(session.expiresAt) <= Date.now()) {
        await endSession(true)
      } else {
        setState({
          ...INITIAL,
          status: 'authenticated',
          role: session.role,
          expiresAt: session.expiresAt,
          center,
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [endSession])

  useEffect(() => {
    setTokenGetter(() => tokenStore.peekToken())
    onUnauthorized(() => void endSession(true))
    return () => onUnauthorized(null)
  }, [endSession])

  // Expire the session at the server-provided expiresAt (REQ-FUNC-AUTH.5, TBD-06).
  const { expiresAt } = state
  useEffect(() => {
    if (!expiresAt) return
    const target = Date.parse(expiresAt)
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = target - Date.now()
      if (remaining <= 0) {
        void endSession(true)
        return
      }
      timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT_MS))
    }
    schedule()
    return () => clearTimeout(timer)
  }, [expiresAt, endSession])

  const refreshCenter = useCallback(async () => {
    if (centerInFlight.current) return
    centerInFlight.current = true
    try {
      const center = await getOwnCollectionCenter()
      try {
        await tokenStore.saveCenter(center)
      } catch {
        // Cache write failed: keep the center in memory for this session.
      }
      setState((prev) =>
        prev.status === 'authenticated' ? { ...prev, center, centerNotice: null } : prev,
      )
    } catch (error) {
      const notice = describeApiError(error)
      setState((prev) =>
        prev.status === 'authenticated' ? { ...prev, centerNotice: notice } : prev,
      )
    } finally {
      centerInFlight.current = false
    }
  }, [])

  // Recover a missing Collection Center once, and again whenever the browser comes back online.
  const needsCenter = state.status === 'authenticated' && state.center === null
  useEffect(() => {
    if (needsCenter && online) queueMicrotask(() => void refreshCenter())
  }, [needsCenter, online, refreshCenter])

  const login = useCallback(async (username: string, password: string) => {
    const data = await staffLogin(username, password)
    try {
      await tokenStore.saveSession({
        token: data.token,
        role: data.role,
        expiresAt: data.expiresAt,
      })
    } catch {
      throw createStorageError()
    }
    // The Collection Center is loaded by the recovery effect above.
    setState({
      ...INITIAL,
      status: 'authenticated',
      role: data.role,
      expiresAt: data.expiresAt,
    })
  }, [])

  const logout = useCallback(() => endSession(false), [endSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      role: state.role,
      center: state.center,
      expired: state.expired,
      centerNotice: state.centerNotice,
      refreshCenter,
      login,
      logout,
    }),
    [state, refreshCenter, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
