import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { isAggregatorRole } from '../auth/roles'
import { useAggregatorAuth } from '../auth/useAggregatorAuth'

// UX only: sends visitors to the right screen. The backend enforces authorization on every request.
// No loading state: the aggregator session lives in memory and is never restored.
export default function RequireAggregatorSession() {
  const { status, role } = useAggregatorAuth()
  const location = useLocation()

  if (status === 'anonymous') {
    return <Navigate to="/aggregator/login" replace state={{ from: location.pathname + location.search }} />
  }
  if (!isAggregatorRole(role)) return <Navigate to="/403" replace />
  return <Outlet />
}
