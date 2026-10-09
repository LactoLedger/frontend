// Stub API for REAL Service Worker testing (MSW cannot intercept requests made from a Service Worker).
// Plain Node, no dependencies. Run: npm run stub:api   (port: STUB_PORT, default 8081)
//
// POST /api/v1/intakes implements the PROPOSED idempotency semantics (ADR-0007, pending SRS edit):
//   first request with a key -> 201 and the record; replay of the same key + same body -> 200 and the
//   ORIGINAL record; same key + different body -> 409; missing key -> 400.
// All nf / snf / payoutAmount values are FIXED FAKES. There is no pricing logic in this file.
//
// STUB_DROP_FIRST_RESPONSE=1 : for the first request of each key the record is stored and then the socket
// is destroyed without a reply (a lost response after commit).
// GET /__stub/stats -> { received, created, replayed, conflicts, duplicatesCreated }  (must stay 0)
// POST /__stub/reset clears all records and stats and restores the startup config.
// POST /__stub/config { dropFirstResponse?, sessionSeconds? } changes those two settings at runtime.
// GET /__stub/intakes -> [{ key, farmerId, recordedAt, recordedAtHeader, count }] stored records.
import { createServer } from 'node:http'

const PORT = Number(process.env.STUB_PORT ?? 8081)
const STARTUP_CONFIG = {
  dropFirstResponse: process.env.STUB_DROP_FIRST_RESPONSE === '1',
  sessionSeconds: Number(process.env.STUB_SESSION_SECONDS ?? 3600),
}
let config = { ...STARTUP_CONFIG } // changed at runtime through POST /__stub/config
const TOKEN = 'stub-token'
const CENTER = { collectionCenterId: 'stub-center-1', name: 'Stub Collection Center', region: 'Central' }
const DEMO = { username: 'demo-admin', password: 'demo-password' }

const FARMERS = Array.from({ length: 8 }, (_, i) => ({
  farmerId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  mobileNumber: `077123${4000 + i * 7}`,
  phoneType: 'FEATURE_PHONE',
  registrationComplete: i !== 3, // one Farmer without consent
  bankDisbursementEligible: false,
  createdAt: '2026-01-15T08:00:00Z',
}))

let intakes = new Map() // key -> { bodyJson, record, dropped }
let stats = { received: 0, created: 0, replayed: 0, conflicts: 0, duplicatesCreated: 0 }
let createdPerKey = new Map()

const reset = () => {
  config = { ...STARTUP_CONFIG }
  intakes = new Map()
  createdPerKey = new Map()
  stats = { received: 0, created: 0, replayed: 0, conflicts: 0, duplicatesCreated: 0 }
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, X-Recorded-At',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  })
  res.end(JSON.stringify(body))
}

const ok = (res, data, meta = null, status = 200) =>
  send(res, status, { success: true, data, error: null, meta })
const fail = (res, status, error) => send(res, status, { success: false, data: null, error, meta: null })

function readJson(req) {
  return new Promise((resolve) => {
    let text = ''
    req.on('data', (chunk) => (text += chunk))
    req.on('end', () => {
      try {
        resolve(JSON.parse(text))
      } catch {
        resolve(null)
      }
    })
  })
}

const authorized = (req) => req.headers.authorization === `Bearer ${TOKEN}`

async function handleIntake(req, res) {
  if (!authorized(req)) return fail(res, 401, 'Invalid or expired authentication token')
  const key = req.headers['idempotency-key']
  if (typeof key !== 'string' || key.trim() === '') return fail(res, 400, 'Invalid request')
  const body = await readJson(req)
  stats.received += 1
  const numeric = ['volumeLiters', 'lr', 'fatPercent']
  if (
    !body ||
    typeof body.farmerId !== 'string' ||
    typeof body.collectionCenterId !== 'string' ||
    numeric.some((field) => typeof body[field] !== 'number')
  ) {
    return fail(res, 400, 'Invalid or missing intake measurement')
  }
  if (body.collectionCenterId !== CENTER.collectionCenterId) {
    return fail(res, 403, 'Insufficient privileges for this action')
  }
  const farmer = FARMERS.find((f) => f.farmerId === body.farmerId)
  if (!farmer || !farmer.registrationComplete) {
    return fail(res, 404, 'Farmer not found or registration incomplete')
  }

  const bodyJson = JSON.stringify(body)
  const existing = intakes.get(key)
  if (existing) {
    if (existing.bodyJson !== bodyJson) {
      stats.conflicts += 1
      return fail(res, 409, 'Idempotency key reused with a different request')
    }
    stats.replayed += 1
    return ok(res, existing.record, null, 200)
  }

  const recordedAtHeader = typeof req.headers['x-recorded-at'] === 'string' ? req.headers['x-recorded-at'] : null
  const recordedAt = typeof req.headers['x-recorded-at'] === 'string' ? req.headers['x-recorded-at'] : new Date().toISOString()
  const record = {
    intakeId: `stub-intake-${intakes.size + 1}`,
    ...body,
    recordedAt,
    // fixed fake values: pricing lives only in the backend PricingEngine
    nf: 0,
    snf: 0,
    payoutAmount: 0,
  }
  intakes.set(key, { bodyJson, record, recordedAtHeader })
  stats.created += 1
  const count = (createdPerKey.get(key) ?? 0) + 1
  createdPerKey.set(key, count)
  if (count > 1) stats.duplicatesCreated += 1

  if (config.dropFirstResponse) {
    req.socket.destroy() // committed, but the client never sees the reply
    return undefined
  }
  return ok(res, record, null, 201)
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
  if (req.method === 'OPTIONS') return send(res, 204, {})

  if (url.pathname === '/__stub/stats') return send(res, 200, stats)
  if (url.pathname === '/__stub/intakes' && req.method === 'GET') {
    // Only what the tests need. No tokens, no bodies beyond the Farmer and the entry time.
    return send(
      res,
      200,
      [...intakes].map(([key, entry]) => ({
        key,
        farmerId: entry.record.farmerId,
        recordedAt: entry.record.recordedAt,
        recordedAtHeader: entry.recordedAtHeader,
        count: createdPerKey.get(key) ?? 0,
      })),
    )
  }
  if (url.pathname === '/__stub/config' && req.method === 'POST') {
    const body = await readJson(req)
    if (typeof body?.dropFirstResponse === 'boolean') config.dropFirstResponse = body.dropFirstResponse
    if (typeof body?.sessionSeconds === 'number' && body.sessionSeconds > 0) config.sessionSeconds = body.sessionSeconds
    return send(res, 200, config)
  }
  if (url.pathname === '/__stub/reset' && req.method === 'POST') {
    reset()
    return send(res, 200, { reset: true })
  }

  if (url.pathname === '/api/v1/auth/staff/login' && req.method === 'POST') {
    const body = await readJson(req)
    if (body?.username === DEMO.username && body?.password === DEMO.password) {
      return ok(res, {
        token: TOKEN,
        tokenType: 'Bearer',
        expiresAt: new Date(Date.now() + config.sessionSeconds * 1000).toISOString(),
        role: 'COLLECTION_CENTER_ADMIN',
      })
    }
    return fail(res, 401, 'Invalid credentials')
  }

  if (url.pathname === '/api/v1/collection-centers' && req.method === 'GET') {
    if (!authorized(req)) return fail(res, 401, 'Invalid or expired authentication token')
    return ok(res, [CENTER], { total: 1, page: 1, limit: 20, totalPages: 1 })
  }

  if (url.pathname === '/api/v1/farmers' && req.method === 'GET') {
    if (!authorized(req)) return fail(res, 401, 'Invalid or expired authentication token')
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1)
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 20) || 20))
    const search = url.searchParams.get('search') ?? ''
    const matching = FARMERS.filter((f) => f.mobileNumber.startsWith(search))
    const start = (page - 1) * limit
    return ok(res, matching.slice(start, start + limit), {
      total: matching.length,
      page,
      limit,
      totalPages: Math.ceil(matching.length / limit),
    })
  }

  if (url.pathname === '/api/v1/intakes' && req.method === 'POST') return handleIntake(req, res)

  return fail(res, 404, 'Resource not found')
})

server.listen(PORT, () => {
  console.log(`Stub API on http://localhost:${PORT} (drop first response: ${config.dropFirstResponse})`)
})
