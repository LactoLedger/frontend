import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AggregatorAuthProvider from '../auth/AggregatorAuthProvider'
import { setAggregatorSession } from '../auth/aggregatorSession'
import AuthProvider from '../auth/AuthProvider'
import PortalAuthProvider from '../auth/PortalAuthProvider'
import { setPortalSession } from '../auth/portalSession'
import { tokenStore } from '../auth/tokenStore'
import AppRoutes from '../routes/AppRoutes'
import LocationSpy from './LocationSpy'

export const TEST_CENTER = {
  collectionCenterId: 'mock-center-1',
  name: 'Demo Collection Center',
  region: 'Central',
}

export async function seedSession(
  role = 'COLLECTION_CENTER_ADMIN',
  expiresInMs = 60 * 60 * 1000,
  withCenter = true,
) {
  await tokenStore.saveSession({
    token: role === 'COLLECTION_CENTER_STAFF' ? 'mock-token-staff' : 'mock-token',
    role,
    expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
  })
  if (withCenter) await tokenStore.saveCenter(TEST_CENTER)
}

// In-memory portal session (decision D1): nothing is written to any storage.
export function seedPortalSession(expiresInMs = 60 * 60 * 1000, token = 'mock-farmer-token-1') {
  setPortalSession({
    token,
    expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
  })
}

// In-memory aggregator session: nothing is written to any storage.
export function seedAggregatorSession(expiresInMs = 60 * 60 * 1000, token = 'mock-aggregator-token') {
  setAggregatorSession({
    token,
    expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
  })
}

export { currentLocation } from './locationState'

export function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationSpy />
      <AuthProvider>
        <PortalAuthProvider>
          <AggregatorAuthProvider>
            <AppRoutes />
          </AggregatorAuthProvider>
        </PortalAuthProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
}
