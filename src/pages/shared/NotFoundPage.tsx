import { Link } from 'react-router-dom'
import { isStaffRole } from '../../auth/roles'
import { useAuth } from '../../auth/useAuth'

// Route: /404 (SRS §4.1). Serves all three surfaces (REQ-FUNC-AUTH.3/.6, REQ-FUNC-PORTAL.10).
// Client-side role checks are UX only, never security. Authorization is enforced by the backend.
export default function NotFoundPage() {
  const { status, role } = useAuth()
  const hasStaffSession = status === 'authenticated' && isStaffRole(role)
  return (
    <main className="!mt-12 !max-w-sm text-center">
      <div className="mb-5 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f1f0ec] text-gray-500">
        <span aria-hidden="true" className="text-3xl font-bold">?</span>
      </div>
      <h1 className="text-xl font-bold">Page not found</h1>
      <p className="text-sm text-gray-500">This page does not exist.</p>
      <Link to={hasStaffSession ? '/intake/new' : '/login'} className="btn btn-primary mt-4 px-6">
        {hasStaffSession ? 'Go to Intake' : 'Go to sign in'}
      </Link>
    </main>
  )
}
