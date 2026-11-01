import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { isFarmerRole } from '../auth/roles'
import { usePortalAuth } from '../auth/usePortalAuth'

// UX only: sends visitors to the right screen. The backend enforces authorization on every request.
// No loading state: the portal session lives in memory and is never restored (decision D1).
export default function RequirePortalSession() {
  const { status, role } = usePortalAuth()
  const location = useLocation()

  if (status === 'anonymous') {
    return <Navigate to="/portal/login" replace state={{ from: location.pathname + location.search }} />
  }
  if (!isFarmerRole(role)) return <Navigate to="/403" replace />
  return <Outlet />
}
