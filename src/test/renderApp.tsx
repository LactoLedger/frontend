import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AuthProvider from '../auth/AuthProvider'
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

export { currentLocation } from './locationState'

export function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationSpy />
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  )
}
