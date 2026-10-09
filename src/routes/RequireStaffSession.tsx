import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { isStaffRole } from '../auth/roles'
import { useAuth } from '../auth/useAuth'

const LIMITED_PATH = '/intake/new'

// UX only: sends visitors to the right screen. The backend enforces authorization on every request.
export default function RequireStaffSession() {
  const { status, role, limited } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <p role="status" className="p-6 text-secondary">
        Loading…
      </p>
    )
  }
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  if (!isStaffRole(role)) return <Navigate to="/403" replace />
  // Limited (offline grace) mode: recording Intakes is the only thing that works. UX only.
  if (limited && location.pathname !== LIMITED_PATH) return <Navigate to={LIMITED_PATH} replace />
  return <Outlet />
}
