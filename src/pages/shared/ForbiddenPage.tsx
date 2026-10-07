import { Link } from 'react-router-dom'
import { isStaffRole } from '../../auth/roles'
import { useAuth } from '../../auth/useAuth'

// Route: /403 (SRS §4.1). Serves all three surfaces (REQ-FUNC-AUTH.3/.6, REQ-FUNC-PORTAL.10).
// Client-side role checks are UX only, never security. Authorization is enforced by the backend.
export default function ForbiddenPage() {
  const { status, role } = useAuth()
  const hasStaffSession = status === 'authenticated' && isStaffRole(role)
  return (
    <main className="!mt-12 !max-w-md text-center">
      <h1 className="text-2xl font-bold text-error">Access denied</h1>
      <p>You do not have access to this page.</p>
      <Link to={hasStaffSession ? '/intake/new' : '/login'} className="btn btn-primary">
        {hasStaffSession ? 'Go to Intake' : 'Go to sign in'}
      </Link>
    </main>
  )
}
