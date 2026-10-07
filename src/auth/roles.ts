import type { StaffRole } from '../api/types'

// UX only: decides which screens to show. The backend enforces authorization.
export function isStaffRole(role: string | null | undefined): role is StaffRole {
  return role === 'COLLECTION_CENTER_STAFF' || role === 'COLLECTION_CENTER_ADMIN'
}
