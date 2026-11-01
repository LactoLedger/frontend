import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listFarmers } from '../api/farmersApi'
import { farmerCache } from '../features/farmers/farmerCache'
import '../features/farmers/registerSessionCleanup'
import { server } from '../mocks/server'
import { TEST_CENTER, seedSession } from '../test/renderApp'
import AuthProvider from './AuthProvider'
import { tokenStore } from './tokenStore'
import { useAuth } from './useAuth'

// Grace window shortened so the "grace ends" timer can be observed. It is a getter so a test that does NOT
// observe that timer can widen it: with a real 1 s window, a slow machine let the timer end the session in the
// middle of such a test (wall-clock race). `grace.ms` is reset to 1000 after every test.
const grace = vi.hoisted(() => ({ ms: 1000 }))
vi.mock('../config/session', () => ({
  get OFFLINE_GRACE_MS() {
    return grace.ms
  },
}))

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}
afterEach(() => {
  grace.ms = 1000
  setOnline(true)
})

const CACHED_FARMER = { farmerId: 'f1', mobileNumber: '0771234567', registrationComplete: true }

function Probe() {
  const { status, limited, canSignInAgain, expired, signInAgain, center } = useAuth()
  return (
    <div>
      <p>status:{status}</p>
      <p>limited:{String(limited)}</p>
      <p>canSignInAgain:{String(canSignInAgain)}</p>
      <p>expired:{String(expired)}</p>
      <p>center:{center?.name ?? 'none'}</p>
      <button onClick={() => void signInAgain()}>sign in again</button>
      <button onClick={() => void listFarmers({ page: 1, limit: 1 }).catch(() => undefined)}>call api</button>
    </div>
  )
}

function LoginProbe() {
  const state = useLocation().state as { from?: string } | null
  return <p>login from:{state?.from ?? 'none'}</p>
}

const mountBare = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
  })

describe('AuthProvider offline grace mode (REQ-FUNC-AUTH.5, TBD-06)', () => {
  it('startup: expired within the grace window while offline is limited and keeps the stored session', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -10)
    setOnline(false)
    mountBare()
    await screen.findByText('limited:true')
    expect(screen.getByText('status:authenticated')).toBeInTheDocument()
    expect(screen.getByText('canSignInAgain:false')).toBeInTheDocument()
    expect((await tokenStore.load()).session).not.toBeNull()
    expect(screen.getByText(`center:${TEST_CENTER.name}`)).toBeInTheDocument()
  })

  it('startup: expired while online is ended', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -10)
    mountBare()
    await screen.findByText('status:anonymous')
    expect(screen.getByText('expired:true')).toBeInTheDocument()
    expect((await tokenStore.load()).session).toBeNull()
  })

  it('startup: beyond the grace window is ended even while offline', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -5000)
    setOnline(false)
    mountBare()
    await screen.findByText('status:anonymous')
    expect(screen.getByText('expired:true')).toBeInTheDocument()
  })

  it('timer crossing expiresAt while offline switches to limited, not ended', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', 200)
    setOnline(false)
    mountBare()
    await screen.findByText('status:authenticated')
    expect(screen.getByText('limited:false')).toBeInTheDocument()
    await screen.findByText('limited:true')
    expect(screen.getByText('status:authenticated')).toBeInTheDocument()
    expect((await tokenStore.load()).session).not.toBeNull()
  })

  it('timer crossing expiresAt while online ends the session', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', 150)
    mountBare()
    await screen.findByText('status:authenticated')
    await screen.findByText('status:anonymous')
    expect(screen.getByText('expired:true')).toBeInTheDocument()
  })

  it('the second timer ends a limited session when the grace window is over', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -900)
    setOnline(false)
    mountBare()
    await screen.findByText('limited:true')
    await screen.findByText('status:anonymous')
    expect(screen.getByText('expired:true')).toBeInTheDocument()
    expect((await tokenStore.load()).session).toBeNull()
  })

  it('going online while limited sets canSignInAgain and does not end the session', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -10)
    setOnline(false)
    mountBare()
    await screen.findByText('limited:true')
    setOnline(true)
    await screen.findByText('canSignInAgain:true')
    expect(screen.getByText('status:authenticated')).toBeInTheDocument()
    expect(screen.getByText('limited:true')).toBeInTheDocument()
    expect((await tokenStore.load()).session).not.toBeNull()
  })

  it('makes no network call while limited and offline', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -10, false) // no cached center: would normally be fetched
    setOnline(false)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    mountBare()
    await screen.findByText('limited:true')
    await settle()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('does not fetch the Collection Center when back online while limited (MSW errors on unhandled requests)', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -10, false)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    setOnline(false)
    mountBare()
    await screen.findByText('limited:true')
    setOnline(true)
    await screen.findByText('canSignInAgain:true')
    await settle()
    expect(screen.getByText('center:none')).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('a 401 while limited sets canSignInAgain and keeps the session and the Farmer cache', async () => {
    grace.ms = 60 * 60 * 1000 // this test is about the 401, not the grace timer: the window must not end under load
    server.use(
      http.get('*/api/v1/farmers', () =>
        HttpResponse.json({ success: false, error: 'Invalid or expired authentication token' }, { status: 401 }),
      ),
    )
    await seedSession('COLLECTION_CENTER_STAFF', -10)
    await farmerCache.replaceAll(TEST_CENTER.collectionCenterId, [CACHED_FARMER])
    setOnline(false)
    const user = userEvent.setup()
    mountBare()
    await screen.findByText('limited:true')
    await user.click(screen.getByText('call api'))
    await screen.findByText('canSignInAgain:true')
    expect(screen.getByText('status:authenticated')).toBeInTheDocument()
    expect((await farmerCache.loadForCenter(TEST_CENTER.collectionCenterId)).farmers).toHaveLength(1)
  })

  it('signInAgain ends the session softly, clears the Farmer cache and preserves the path as `from`', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -10)
    await farmerCache.replaceAll(TEST_CENTER.collectionCenterId, [CACHED_FARMER])
    setOnline(false)
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/intake/new?x=1']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginProbe />} />
            <Route path="*" element={<Probe />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    await screen.findByText('limited:true')
    // The Farmer cache survives limited mode.
    expect((await farmerCache.loadForCenter(TEST_CENTER.collectionCenterId)).farmers).toHaveLength(1)
    setOnline(true)
    await user.click(await screen.findByText('sign in again'))
    await screen.findByText('login from:/intake/new?x=1')
    await waitFor(async () =>
      expect((await farmerCache.loadForCenter(TEST_CENTER.collectionCenterId)).farmers).toHaveLength(0),
    )
    expect((await tokenStore.load()).session).toBeNull()
  })
})
