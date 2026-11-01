import { useContext } from 'react'
import { PortalAuthContext } from './portalAuthContext'
import type { PortalAuthContextValue } from './portalAuthContext'

export function usePortalAuth(): PortalAuthContextValue {
  const value = useContext(PortalAuthContext)
  if (!value) throw new Error('usePortalAuth must be used inside PortalAuthProvider')
  return value
}
