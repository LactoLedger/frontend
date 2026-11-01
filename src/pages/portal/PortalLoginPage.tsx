import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { isApiError } from '../../api/errors'
import { normalizeMobileNumber, validateMobileNumber, validatePassword } from '../../auth/portalLoginValidation'
import { usePortalAuth } from '../../auth/usePortalAuth'
import FormMessage from '../../components/form/FormMessage'
import TextField from '../../components/form/TextField'
import { collect, useFormErrors } from '../../hooks/useFormErrors'

const FIELDS = ['mobileNumber', 'password'] as const

// Decision D2: every 401 shows this one text. The backend gives the same 401 for an unknown number,
// a wrong password, a FEATURE_PHONE Farmer and a Farmer without portal credentials (ADR-0004 F4),
// so the client cannot and must not tell them apart. TBD-19: no lockout exists, so none is claimed.
const SIGN_IN_FAILED =
  'We could not sign you in. Check your mobile number and password. If you have not been given Farmer Portal access, please contact your Collection Center.'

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

// Route: /portal/login (SRS §4.1). Never echoes server text, a status code or the credentials.
export default function PortalLoginPage() {
  const { status, expired, login } = usePortalAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [mobileNumber, setMobileNumber] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const form = useFormErrors(FIELDS)

  const from = (location.state as { from?: string } | null)?.from ?? '/portal/dashboard'

  if (status === 'authenticated') return <Navigate to={from} replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    const valid = form.check(
      collect([
        ['mobileNumber', validateMobileNumber(mobileNumber)],
        ['password', validatePassword(password)],
      ]),
    )
    if (!valid) return

    setSubmitting(true)
    try {
      await login(normalizeMobileNumber(mobileNumber), password)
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
          Farmer Portal: check your receipts and balance
        </h1>
      </div>
      {expired && (
        <p role="status" className="rounded-xl bg-accent-tint p-3 text-accent-dark">
          Your session has ended. Please sign in again.
        </p>
      )}
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="card space-y-4 border-t-4 border-t-primary p-8">
        <TextField
          label="Mobile number"
          type="tel"
          inputMode="tel"
          name="mobileNumber"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={mobileNumber}
          onChange={(value) => {
            setMobileNumber(value)
            form.onChange('mobileNumber', validateMobileNumber(value))
          }}
          onBlur={() => form.setError('mobileNumber', validateMobileNumber(mobileNumber))}
          error={form.errors.mobileNumber}
          inputRef={form.ref('mobileNumber')}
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
        <p className="text-xs text-gray-500">
          Only available if you have registered a smartphone with your Collection Center.
        </p>
        <FormMessage>{formError}</FormMessage>
        <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
        <div className="border-t border-gray-100 pt-5 text-center">
          <Link to="/login" className="text-sm text-gray-500 underline">
            Staff or Admin? Sign in here
          </Link>
        </div>
      </form>
    </main>
    </div>
  )
}
