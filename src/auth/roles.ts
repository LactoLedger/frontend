import type { StaffRole } from '../api/types'

// UX only: decides which screens to show. The backend enforces authorization.
export function isStaffRole(role: string | null | undefined): role is StaffRole {
  return role === 'COLLECTION_CENTER_STAFF' || role === 'COLLECTION_CENTER_ADMIN'
}

// UX only. The backend enforces that portal routes accept the Farmer role alone.
export function isFarmerRole(role: string | null | undefined): role is 'FARMER' {
  return role === 'FARMER'
}

// UX only. The backend enforces that aggregate routes accept the Aggregator Management role alone.
export function isAggregatorRole(role: string | null | undefined): role is 'AGGREGATOR_MANAGEMENT' {
  return role === 'AGGREGATOR_MANAGEMENT'
}
