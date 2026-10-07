import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RequireStaffSession from '../routes/RequireStaffSession'
import { server } from '../mocks/server'
import { renderApp, seedSession, TEST_CENTER } from '../test/renderApp'
import AuthProvider from './AuthProvider'
import { registerSessionEndCleanup } from './sessionCleanup'
import { tokenStore } from './tokenStore'
import { useAuth } from './useAuth'

const CENTERS = '*/api/v1/collection-centers'

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

afterEach(() => setOnline(true))

function centerOk() {
  return HttpResponse.json({
    success: true,
    data: [TEST_CENTER],
    error: null,
    meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
  })
}

function Probe() {
  const { status, login, logout } = useAuth()
  return (
    <div>
      <p>status:{status}</p>
      <button onClick={() => void login('demo-admin', 'demo-password').catch(() => {})}>login</button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  )
}

describe('AuthProvider storage failures (REQ-FUNC-AUTH.5)', () => {
  it('becomes anonymous and the guard goes to /login when the store cannot be read', async () => {
    vi.spyOn(tokenStore, 'load').mockRejectedValue(new Error('blocked'))
    render(
      <MemoryRouter initialEntries={['/farmers']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<p>login page</p>} />
            <Route element={<RequireStaffSession />}>
              <Route path="/farmers" element={<p>farmers</p>} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('login page')).toBeInTheDocument()
  })

  it('shows a storage-specific message when the session cannot be saved', async () => {
    vi.spyOn(tokenStore, 'saveSession').mockRejectedValue(new Error('quota'))
    const user = userEvent.setup()
    renderApp('/login')
    await user.type(await screen.findByLabelText('Username'), 'demo-admin')
    await user.type(screen.getByLabelText('Password'), 'demo-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/blocking offline storage/)).toBeInTheDocument()
    expect(screen.queryByText(/Sign-in failed/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Cannot reach/)).not.toBeInTheDocument()
  })
})

describe('Collection Center recovery', () => {
  it('retries automatically when the browser comes back online', async () => {
    let calls = 0
    server.use(
      http.get(CENTERS, () => {
        calls += 1
        return centerOk()
      }),
    )
    setOnline(false)
    await seedSession('COLLECTION_CENTER_STAFF', 60_000, false)
    renderApp('/intake/new')
    expect(await screen.findByText('Collection Center unavailable')).toBeInTheDocument()
    expect(calls).toBe(0)
    setOnline(true)
    expect(await screen.findByText('Demo Collection Center · Central')).toBeInTheDocument()
    expect(calls).toBe(1)
  })

  it('offers "Try again" while the center is missing and hides the notice on success', async () => {
    server.use(http.get(CENTERS, () => HttpResponse.error()))
    await seedSession('COLLECTION_CENTER_STAFF', 60_000, false)
    const user = userEvent.setup()
    renderApp('/intake/new')
    const retry = await screen.findByRole('button', { name: 'Try again' })
    server.use(http.get(CENTERS, () => centerOk()))
    await user.click(retry)
    expect(await screen.findByText('Demo Collection Center · Central')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument())
  })
})

describe('session-end cleanup registry (REQ-FUNC-AUTH.5)', () => {
  it('runs registered cleanups on logout, even if one throws', async () => {
    const ok = vi.fn()
    const bad = vi.fn(() => {
      throw new Error('boom')
    })
    const offOk = registerSessionEndCleanup(ok)
    const offBad = registerSessionEndCleanup(bad)
    await seedSession()
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await screen.findByText('status:authenticated')
    await user.click(screen.getByText('logout'))
    await screen.findByText('status:anonymous')
    await waitFor(() => expect(ok).toHaveBeenCalledTimes(1))
    expect(bad).toHaveBeenCalledTimes(1)
    expect((await tokenStore.load()).session).toBeNull()
    offOk()
    offBad()
  })

  it('runs cleanups when a protected call returns 401', async () => {
    const cleanup = vi.fn()
    const off = registerSessionEndCleanup(cleanup)
    server.use(http.get(CENTERS, () => HttpResponse.json({ success: false, error: 'x' }, { status: 401 })))
    await seedSession('COLLECTION_CENTER_STAFF', 60_000, false)
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await screen.findByText('status:anonymous')
    await waitFor(() => expect(cleanup).toHaveBeenCalled())
    off()
  })
})
