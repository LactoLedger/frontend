import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { ReactNode } from 'react'
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom'
import { getOwnCollectionCenter } from '../api/centersApi'
import { staffLogin } from '../api/authApi'
import { describeApiError } from '../api/errors'
import { onUnauthorized, setTokenGetter } from '../api/http'
import type { CollectionCenter } from '../api/types'
import { OFFLINE_GRACE_MS } from '../config/session'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { AuthContext } from './authContext'
import type { AuthContextValue, AuthStatus } from './authContext'
import { createStorageError } from './authErrors'
import { runSessionEndCleanups } from './sessionCleanup'
import { sessionPhase } from './sessionPhase'
import { tokenStore } from './tokenStore'

const MAX_TIMEOUT_MS = 2 ** 31 - 1

interface SessionState {
  status: AuthStatus
  role: string | null
  expiresAt: string | null
  center: CollectionCenter | null
  expired: boolean
  limited: boolean
  canSignInAgain: boolean
  centerNotice: string | null
}

const INITIAL: SessionState = {
  status: 'loading',
  role: null,
  expiresAt: null,
  center: null,
  expired: false,
  limited: false,
  canSignInAgain: false,
  centerNotice: null,
}

type GoToLogin = () => void

// Renders only inside a Router. Lets signInAgain() navigate without making the provider
// depend on one (the provider is also mounted bare in unit tests).
function LoginNavigator({ targetRef }: { targetRef: RefObject<GoToLogin | null> }) {
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.pathname + location.search
  useEffect(() => {
    targetRef.current = () => void navigate('/login', { replace: true, state: { from } })
    return () => {
      targetRef.current = null
    }
  }, [targetRef, navigate, from])
  return null
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(INITIAL)
  const online = useOnlineStatus()
  const inRouter = useInRouterContext()
  const centerInFlight = useRef(false)
  const goToLogin = useRef<GoToLogin | null>(null)
  const limitedRef = useRef(false)
  useEffect(() => {
    limitedRef.current = state.limited
  }, [state.limited])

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
      } else {
        const phase = sessionPhase({
          now: Date.now(),
          expiresAt: Date.parse(session.expiresAt),
          online: navigator.onLine,
          graceMs: OFFLINE_GRACE_MS,
        })
        if (phase === 'ended') {
          await endSession(true)
        } else {
          setState({
            ...INITIAL,
            status: 'authenticated',
            role: session.role,
            expiresAt: session.expiresAt,
            limited: phase === 'limited',
            center,
          })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [endSession])

  useEffect(() => {
    setTokenGetter(() => tokenStore.peekToken())
    onUnauthorized(() => {
      // Limited mode: keep the Farmer cache and the queue until the user chooses to sign in again.
      if (limitedRef.current) setState((prev) => ({ ...prev, canSignInAgain: true }))
      else void endSession(true)
    })
    return () => onUnauthorized(null)
  }, [endSession])

  // Valid -> at expiresAt: ended (online) or limited (offline). Limited -> at expiresAt + grace: ended.
  // REQ-FUNC-AUTH.5, TBD-06 (OFFLINE_GRACE_MS is an assumption).
  const { expiresAt, limited } = state
  useEffect(() => {
    if (!expiresAt) return
    const expiry = Date.parse(expiresAt)
    const target = limited ? expiry + OFFLINE_GRACE_MS : expiry
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = target - Date.now()
      if (remaining <= 0) {
        const phase = sessionPhase({
          now: Date.now(),
          expiresAt: expiry,
          online: navigator.onLine,
          graceMs: OFFLINE_GRACE_MS,
        })
        if (phase === 'limited') {
          setState((prev) => (prev.status === 'authenticated' ? { ...prev, limited: true } : prev))
        } else {
          void endSession(true)
        }
        return
      }
      timer = setTimeout(schedule, Math.min(remaining, MAX_TIMEOUT_MS))
    }
    schedule()
    return () => clearTimeout(timer)
  }, [expiresAt, limited, endSession])

  // Back online while limited: never log out by itself, just offer "Sign in to send".
  useEffect(() => {
    if (limited && online) {
      queueMicrotask(() => setState((prev) => (prev.limited ? { ...prev, canSignInAgain: true } : prev)))
    }
  }, [limited, online])

  const refreshCenter = useCallback(async () => {
    if (centerInFlight.current || limitedRef.current) return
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
  const needsCenter = state.status === 'authenticated' && state.center === null && !state.limited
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

  const signInAgain = useCallback(async () => {
    const go = goToLogin.current // captured before the session (and its route) changes
    await endSession(true)
    go?.()
  }, [endSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      role: state.role,
      center: state.center,
      expired: state.expired,
      limited: state.limited,
      canSignInAgain: state.canSignInAgain,
      centerNotice: state.centerNotice,
      refreshCenter,
      signInAgain,
      login,
      logout,
    }),
    [state, refreshCenter, signInAgain, login, logout],
  )

  return (
    <AuthContext.Provider value={value}>
      {inRouter && <LoginNavigator targetRef={goToLogin} />}
      {children}
    </AuthContext.Provider>
  )
}
