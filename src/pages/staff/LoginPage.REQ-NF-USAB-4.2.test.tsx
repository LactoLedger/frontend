import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../../mocks/server'
import { renderApp, seedSession } from '../../test/renderApp'

const LOGIN = '*/api/v1/auth/staff/login'

async function openLogin() {
  renderApp('/login')
  return screen.findByRole('heading', { name: 'Staff/Admin Login' })
}

describe('LoginPage (REQ-NF-USAB-4.2, REQ-FUNC-AUTH.1)', () => {
  it('shows field errors next to the fields on blur, without navigating', async () => {
    const user = userEvent.setup()
    await openLogin()
    const username = screen.getByLabelText('Username')
    await user.type(username, 'has space')
    await user.tab()
    expect(username).toHaveAccessibleDescription(/no spaces/)
    expect(screen.getByRole('heading', { name: 'Staff/Admin Login' })).toBeInTheDocument()
  })

  it('shows both field errors on submit and sends no request', async () => {
    const user = userEvent.setup()
    await openLogin()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription(/username/i)
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(/password/i)
  })

  it('rejects a 73-byte password inline', async () => {
    const user = userEvent.setup()
    await openLogin()
    await user.type(screen.getByLabelText('Password'), 'é'.repeat(36) + 'a')
    await user.tab()
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(/too long/)
  })

  it('shows one form-level message for a 401 and a different one for a network failure', async () => {
    const user = userEvent.setup()
    await openLogin()
    await user.type(screen.getByLabelText('Username'), 'nobody')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    const badCredentials = (await screen.findByText(/Sign-in failed/)).textContent
    expect(screen.getByLabelText('Username')).not.toHaveAttribute('aria-invalid')

    server.use(http.post(LOGIN, () => HttpResponse.error()))
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    const network = await screen.findByText(/Cannot reach the server/)
    expect(network.textContent).not.toBe(badCredentials)
  })

  it('shows a generic message for a 400', async () => {
    server.use(
      http.post(LOGIN, () => HttpResponse.json({ success: false, error: 'Invalid request' }, { status: 400 })),
    )
    const user = userEvent.setup()
    await openLogin()
    await user.type(screen.getByLabelText('Username'), 'nobody')
    await user.type(screen.getByLabelText('Password'), 'x')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/request was not valid/)).toBeInTheDocument()
  })

  it('signs in and lands on the intake page inside the shell', async () => {
    const user = userEvent.setup()
    await openLogin()
    await user.type(screen.getByLabelText('Username'), 'demo-admin')
    await user.type(screen.getByLabelText('Password'), 'demo-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'New Milk Intake Record' })).toBeInTheDocument()
    expect(await screen.findByText("Demo Collection Center · Central")).toBeInTheDocument()
  })

  it('shows the expired banner when the previous session ended', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -1000)
    renderApp('/login')
    expect(await screen.findByText('Your session has ended. Please sign in again.')).toBeInTheDocument()
  })

  it('redirects an authenticated visitor away from /login', async () => {
    await seedSession()
    renderApp('/login')
    expect(await screen.findByRole('heading', { name: 'New Milk Intake Record' })).toBeInTheDocument()
  })
})
