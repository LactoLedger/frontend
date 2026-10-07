// Dev/test mocks (MSW). When the backend implements an endpoint, delete its handler here.
// Why: no real Staff/Admin account can log in yet (ADR-0004 risk, TBD-18), so mocks are the only way to see the screens.
import { http, HttpResponse } from 'msw'

// Demo credentials exist only in this file. Never real accounts.
const DEMO_ADMIN = { username: 'demo-admin', password: 'demo-password' }
// Second pair returns a non-Staff/Admin role so the /403 path can be seen in a browser.
const DEMO_BAD_ROLE = { username: 'demo-farmer', password: 'demo-password' }
const MOCK_TOKEN = 'mock-token'
const MOCK_SESSION_MS = 10 * 60 * 1000 // short fake expiry

export const handlers = [
  http.post('*/api/v1/auth/staff/login', async ({ request }) => {
    const body = (await request.json()) as { username?: string; password?: string }
    const matches = (pair: { username: string; password: string }) =>
      body.username === pair.username && body.password === pair.password
    if (matches(DEMO_ADMIN) || matches(DEMO_BAD_ROLE)) {
      return HttpResponse.json({
        success: true,
        data: {
          token: MOCK_TOKEN,
          tokenType: 'Bearer',
          expiresAt: new Date(Date.now() + MOCK_SESSION_MS).toISOString(),
          role: matches(DEMO_ADMIN) ? 'COLLECTION_CENTER_ADMIN' : 'FARMER',
        },
        error: null,
        meta: null,
      })
    }
    return HttpResponse.json(
      { success: false, data: null, error: 'Invalid credentials', meta: null },
      { status: 401 },
    )
  }),

  http.get('*/api/v1/collection-centers', ({ request }) => {
    if (request.headers.get('Authorization') !== `Bearer ${MOCK_TOKEN}`) {
      return HttpResponse.json(
        { success: false, data: null, error: 'Invalid or expired authentication token', meta: null },
        { status: 401 },
      )
    }
    return HttpResponse.json({
      success: true,
      data: [{ collectionCenterId: 'mock-center-1', name: 'Demo Collection Center', region: 'Central' }],
      error: null,
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    })
  }),
]
