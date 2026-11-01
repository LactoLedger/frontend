import { createContext } from 'react'

export type AggregatorAuthStatus = 'authenticated' | 'anonymous'

export interface AggregatorAuthContextValue {
  status: AggregatorAuthStatus
  /** Always "AGGREGATOR_MANAGEMENT" when authenticated (any other role is rejected at login). */
  role: string | null
  /** True when the previous aggregator session ended by expiry or a 401. */
  expired: boolean
  login(username: string, password: string): Promise<void>
  logout(): void
}

export const AggregatorAuthContext = createContext<AggregatorAuthContextValue | null>(null)
