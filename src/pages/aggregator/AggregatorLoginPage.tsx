import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { isApiError } from '../../api/errors'
import { validatePassword, validateUsername } from '../../auth/loginValidation'
import { useAggregatorAuth } from '../../auth/useAggregatorAuth'
import FormMessage from '../../components/form/FormMessage'
import TextField from '../../components/form/TextField'
import { collect, useFormErrors } from '../../hooks/useFormErrors'

const FIELDS = ['username', 'password'] as const

// The backend answers 401 for any bad credential, so every 401 shows this one text.
// TBD-18/TBD-19 are open: there is no way to create an account here and no lockout is claimed.
const SIGN_IN_FAILED = 'We could not sign you in. Check your username and password and try again.'

function messageFor(error: unknown): string {
  if (isApiError(error) && error.kind === 'network') {
    return 'Cannot reach the server. Check your connection and try again.'
  }
  if (isApiError(error) && error.status === 401) return SIGN_IN_FAILED
  if (isApiError(error) && error.status === 400) {
    return 'The sign-in request was not valid. Check your entries and try again.'
  }
  return 'Sign-in is unavailable right now. Please try again later.'
}

// Route: /aggregator/login (not in SRS §4.1; added like /portal/login). Never echoes server text,
// a status code or the credentials.
export default function AggregatorLoginPage() {
  const { status, expired, login } = useAggregatorAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const form = useFormErrors(FIELDS)

  const from = (location.state as { from?: string } | null)?.from ?? '/aggregator/dashboard'

  if (status === 'authenticated') return <Navigate to={from} replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const valid = form.check(
      collect([
        ['username', validateUsername(username)],
        ['password', validatePassword(password)],
      ]),
    )
    if (!valid) return

    setSubmitting(true)
    try {
      await login(username, password)
      void navigate(from, { replace: true })
    } catch (error) {
      setFormError(messageFor(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-linear-to-b from-primary-tint from-0% to-background to-55%">
      <main className="!max-w-md !pt-12">
        <div className="text-center">
          <p className="text-2xl font-bold tracking-tight text-primary">LactoLedger</p>
          <h1 className="mt-2 text-sm font-normal text-primary-dark">
            Aggregator Management: network overview
          </h1>
        </div>
        {expired && (
          <p role="status" className="rounded-xl bg-accent-tint p-3 text-accent-dark">
            Your session has ended. Please sign in again.
          </p>
        )}
        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="card space-y-4 border-t-4 border-t-primary p-8">
          <TextField
            label="Username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            onChange={(value) => {
              setUsername(value)
              form.onChange('username', validateUsername(value))
            }}
            onBlur={() => form.setError('username', validateUsername(username))}
            error={form.errors.username}
            inputRef={form.ref('username')}
          />
          <TextField
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            autoCapitalize="none"
            value={password}
            onChange={(value) => {
              setPassword(value)
              form.onChange('password', validatePassword(value))
            }}
            onBlur={() => form.setError('password', validatePassword(password))}
            error={form.errors.password}
            inputRef={form.ref('password')}
          />
          <FormMessage>{formError}</FormMessage>
          <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </main>
    </div>
  )
}
