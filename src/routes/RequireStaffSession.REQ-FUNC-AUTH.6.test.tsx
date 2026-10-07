import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AuthProvider from '../auth/AuthProvider'
import StaffShell from '../components/shell/StaffShell'
import { seedSession } from '../test/renderApp'
import RequireStaffSession from './RequireStaffSession'

function LoginProbe() {
  const state = useLocation().state as { from?: string } | null
  return <p>login from:{state?.from ?? 'none'}</p>
}

function renderGuarded(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginProbe />} />
          <Route path="/403" element={<p>forbidden page</p>} />
          <Route element={<RequireStaffSession />}>
            <Route element={<StaffShell />}>
              <Route path="/farmers" element={<main>farmers page</main>} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('RequireStaffSession (UX guard; REQ-FUNC-AUTH.3, REQ-FUNC-AUTH.6)', () => {
  it('sends an anonymous visitor to /login and preserves the original path', async () => {
    renderGuarded('/farmers')
    expect(await screen.findByText('login from:/farmers')).toBeInTheDocument()
  })

  it('sends a non-Staff/Admin role to /403', async () => {
    await seedSession('FARMER')
    renderGuarded('/farmers')
    expect(await screen.findByText('forbidden page')).toBeInTheDocument()
  })

  it('renders the shell and the page for Staff and Admin roles', async () => {
    await seedSession('COLLECTION_CENTER_STAFF')
    renderGuarded('/farmers')
    expect(await screen.findByText('farmers page')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  })
})
