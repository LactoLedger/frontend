import { createContext } from 'react'

export type PortalAuthStatus = 'authenticated' | 'anonymous'

export interface PortalAuthContextValue {
  status: PortalAuthStatus
  /** Always "FARMER" when authenticated (any other role is rejected at login). */
  role: string | null
  /** True when the previous portal session ended by expiry or a 401. */
  expired: boolean
  login(mobileNumber: string, password: string): Promise<void>
  logout(): void
}

export const PortalAuthContext = createContext<PortalAuthContextValue | null>(null)
