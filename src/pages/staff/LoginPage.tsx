import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { isApiError } from '../../api/errors'
import { isStorageError } from '../../auth/authErrors'
import { validatePassword, validateUsername } from '../../auth/loginValidation'
import { useAuth } from '../../auth/useAuth'
import { useIntakeQueue } from '../../features/intake/queue/useIntakeQueue'

// Route: /login (SRS §4.1). No Collection Center selector: the center is derived server-side (SRS E.1).
export default function LoginPage() {
  const { status, expired, login } = useAuth()
  const { unsent } = useIntakeQueue()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [usernameError, setUsernameError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const from = (location.state as { from?: string } | null)?.from ?? '/intake/new'

  // Already signed in (also covers the moment right after a successful login).
  if (status === 'authenticated') return <Navigate to={from} replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const uError = validateUsername(username)
    const pError = validatePassword(password)
    setUsernameError(uError)
    setPasswordError(pError)
    setFormError(null)
    if (uError || pError) return

    setSubmitting(true)
    try {
      await login(username, password)
      void navigate(from, { replace: true })
    } catch (error) {
      if (isStorageError(error)) {
        setFormError(
          'This browser is blocking offline storage, so sign-in cannot be remembered. Check your browser settings.',
        )
      } else if (isApiError(error) && error.kind === 'network') {
        setFormError('Cannot reach the server. Check your connection and try again.')
      } else if (isApiError(error) && error.status === 401) {
        setFormError('Sign-in failed. Check your username and password.')
      } else if (isApiError(error) && error.status === 400) {
        setFormError('The sign-in request was not valid. Check your entries and try again.')
      } else {
        setFormError('Sign-in is unavailable right now. Please try again later.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="!mt-8 !max-w-md">
      <div className="text-center">
        <p className="text-2xl font-bold tracking-tight text-primary">LactoLedger</p>
        <h1 className="mt-2 text-sm font-normal text-gray-500">Staff/Admin Login</h1>
      </div>
      {expired && (
        <p role="status" className="rounded-xl bg-accent-tint p-3 text-secondary">
          Your session has ended. Please sign in again.
          {unsent > 0 && ' Saved Intakes will be sent after you sign in.'}
        </p>
      )}
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="card space-y-4 p-8">
        <div>
          <label htmlFor="username" className="mb-1.5 block text-sm font-medium">
            Username
          </label>
          <input
            id="username"
            name="username"
            type="text"
            className="field-input"
            autoComplete="username"
            inputMode="text"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            onBlur={() => setUsernameError(validateUsername(username))}
            aria-invalid={usernameError ? true : undefined}
            aria-describedby={usernameError ? 'username-error' : undefined}
          />
          <p id="username-error" role="alert" className="field-error">
            {usernameError}
          </p>
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            className="field-input"
            autoComplete="current-password"
            autoCapitalize="none"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setPasswordError(validatePassword(password))}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordError ? 'password-error' : undefined}
          />
          <p id="password-error" role="alert" className="field-error">
            {passwordError}
          </p>
        </div>
        <p className="text-xs text-gray-500">
          Your Collection Center is determined from your sign-in. There is no Collection Center selection step.
        </p>
        <p role="alert" className="field-error">
          {formError}
        </p>
        <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="border-t border-gray-100 pt-5 text-center">
          <Link to="/portal/login" className="text-sm text-gray-500 underline">
            Farmer? Go to the Farmer Portal instead →
          </Link>
        </div>
      </form>
    </main>
  )
}
