// Dev/test mocks (MSW). When the backend implements an endpoint, delete its handler here.
// Why: no real Staff/Admin account can log in yet (ADR-0004 risk, TBD-18), so mocks are the only way to see the screens.
import { http, HttpResponse } from 'msw'

// Demo credentials exist only in this file. Never real accounts.
const DEMO_ADMIN = { username: 'demo-admin', password: 'demo-password' }
// Second pair returns a non-Staff/Admin role so the /403 path can be seen in a browser.
const DEMO_BAD_ROLE = { username: 'demo-farmer', password: 'demo-password' }
const MOCK_TOKEN = 'mock-token'
const MOCK_CENTER_ID = 'mock-center-1'
const MOCK_SESSION_MS = 10 * 60 * 1000 // short fake expiry

// About 25 fake Farmers. Mobile numbers share prefixes so "contains" search matters.
// Every 7th Farmer (starting at 3) has no consent recorded (registrationComplete false).
export const MOCK_FARMERS = Array.from({ length: 25 }, (_, i) => ({
  farmerId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  mobileNumber: i < 15 ? `077123${String(4000 + i * 7)}` : `071234${String(5000 + i * 13)}`,
  phoneType: i % 2 === 0 ? 'FEATURE_PHONE' : 'SMARTPHONE',
  registrationComplete: i % 7 !== 3,
  bankDisbursementEligible: false,
  createdAt: i % 5 === 0 ? null : '2026-01-15T08:00:00Z',
}))

const isAuthorized = (request: Request) =>
  request.headers.get('Authorization') === `Bearer ${MOCK_TOKEN}`

const unauthorized = () =>
  HttpResponse.json(
    { success: false, data: null, error: 'Invalid or expired authentication token', meta: null },
    { status: 401 },
  )

const fail = (status: number, error: string) =>
  HttpResponse.json({ success: false, data: null, error, meta: null }, { status })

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
    return fail(401, 'Invalid credentials')
  }),

  http.get('*/api/v1/collection-centers', ({ request }) => {
    if (!isAuthorized(request)) return unauthorized()
    return HttpResponse.json({
      success: true,
      data: [{ collectionCenterId: MOCK_CENTER_ID, name: 'Demo Collection Center', region: 'Central' }],
      error: null,
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    })
  }),

  // Real documented contract (SRS §4.3.4): honours page, limit, search (mobile prefix), sort, order.
  http.get('*/api/v1/farmers', ({ request }) => {
    if (!isAuthorized(request)) return unauthorized()
    const params = new URL(request.url).searchParams
    const page = Math.max(1, Number(params.get('page') ?? 1) || 1)
    const limit = Math.min(100, Math.max(1, Number(params.get('limit') ?? 20) || 20))
    const search = params.get('search') ?? ''
    const sort = params.get('sort') === 'createdAt' ? 'createdAt' : 'mobileNumber'
    const direction = params.get('order') === 'desc' ? -1 : 1

    const matching = MOCK_FARMERS.filter((farmer) => farmer.mobileNumber.startsWith(search)).sort(
      (a, b) => {
        const left = String(a[sort] ?? '')
        const right = String(b[sort] ?? '')
        return (left < right ? -1 : left > right ? 1 : 0) * direction
      },
    )
    const start = (page - 1) * limit
    return HttpResponse.json({
      success: true,
      data: matching.slice(start, start + limit),
      error: null,
      meta: { total: matching.length, page, limit, totalPages: Math.ceil(matching.length / limit) },
    })
  }),

  // ASSUMED contract (Epic 5 not built). Delete when Epic 5 lands.
  http.post('*/api/v1/intakes', async ({ request }) => {
    if (!isAuthorized(request)) return unauthorized()
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const numeric = ['volumeLiters', 'lr', 'fatPercent'] as const
    if (
      !body ||
      typeof body.farmerId !== 'string' ||
      typeof body.collectionCenterId !== 'string' ||
      numeric.some((field) => typeof body[field] !== 'number')
    ) {
      return fail(400, 'Invalid or missing intake measurement')
    }
    if (body.collectionCenterId !== MOCK_CENTER_ID) {
      return fail(403, 'Insufficient privileges for this action')
    }
    const farmer = MOCK_FARMERS.find((f) => f.farmerId === body.farmerId)
    if (!farmer || !farmer.registrationComplete) {
      return fail(404, 'Farmer not found or registration incomplete')
    }
    // Fixed fake values; pricing lives only in the backend PricingEngine.
    return HttpResponse.json(
      {
        success: true,
        data: {
          intakeId: 'mock-intake-1',
          farmerId: body.farmerId,
          collectionCenterId: body.collectionCenterId,
          volumeLiters: body.volumeLiters,
          lr: body.lr,
          fatPercent: body.fatPercent,
          nf: 0,
          snf: 0,
          payoutAmount: 0,
        },
        error: null,
        meta: null,
      },
      { status: 201 },
    )
  }),
]
