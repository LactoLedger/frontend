import { isStaffRole } from './roles'
import { useAuth } from './useAuth'

// UX only: hides controls. The backend enforces authorization.
export function useRole() {
  const { role } = useAuth()
  return { isAdmin: role === 'COLLECTION_CENTER_ADMIN', isStaffOrAdmin: isStaffRole(role) }
}
