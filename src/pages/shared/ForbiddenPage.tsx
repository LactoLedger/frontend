import { Link } from 'react-router-dom'
import { isStaffRole } from '../../auth/roles'
import { useAuth } from '../../auth/useAuth'

// Route: /403 (SRS §4.1). Serves all three surfaces (REQ-FUNC-AUTH.3/.6, REQ-FUNC-PORTAL.10).
// Client-side role checks are UX only, never security. Authorization is enforced by the backend.
export default function ForbiddenPage() {
  const { status, role } = useAuth()
  const hasStaffSession = status === 'authenticated' && isStaffRole(role)
  return (
    <main className="!mt-12 !max-w-sm text-center">
      <div className="mb-5 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-error-tint text-error">
        <span aria-hidden="true" className="text-3xl font-bold">!</span>
      </div>
      <h1 className="text-xl font-bold">Access denied</h1>
      <p className="text-sm text-gray-500">You do not have access to this page.</p>
      <Link to={hasStaffSession ? '/intake/new' : '/login'} className="btn btn-primary mt-4 px-6">
        {hasStaffSession ? 'Go to Intake' : 'Go to sign in'}
      </Link>
    </main>
  )
}
