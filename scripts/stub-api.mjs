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

// Spaces, hyphens and a leading "+" are ignored; 947XXXXXXXX equals 07XXXXXXXX (like the backend).
function canonicalMobile(value) {
  const digits = value.replace(/[\s-]/g, '').replace(/^\+/, '')
  return /^94\d{9}$/.test(digits) ? `0${digits.slice(2)}` : digits
}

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

// ---- Aggregator Management (REQ-FUNC-AUTH.4). Same contract and fake fixtures as src/mocks/aggregateMocks.ts.
// Fixed fakes: nothing is computed or summed here; the totals are written by hand.
const AGG_DEMO = { username: 'demo-aggregator', password: 'demo-password' }
const AGG_TOKEN = 'stub-aggregator-token'
const AGG_CENTERS = [
  { collectionCenterId: 'stub-agg-center-1', name: 'Ambewela Collection Center', region: 'Central', totalVolumeLiters: 1250.5, averageFatPercent: 4.2, averageSnfPercent: 8.5, earnedAmount: 62525, paidAmount: 40000, reversedAmount: 0 },
  { collectionCenterId: 'stub-agg-center-2', name: 'Kandy Hills', region: 'Central', totalVolumeLiters: 980.25, averageFatPercent: 4, averageSnfPercent: 8.4, earnedAmount: 49012.5, paidAmount: 30000, reversedAmount: 1500 },
  { collectionCenterId: 'stub-agg-center-3', name: 'Matale Dairy Point', region: 'Central', totalVolumeLiters: 410, averageFatPercent: 4.5, averageSnfPercent: 8.6, earnedAmount: 20500, paidAmount: 20500, reversedAmount: 0 },
  { collectionCenterId: 'stub-agg-center-4', name: 'Nuwara Eliya Chilling Center', region: 'Central', totalVolumeLiters: 1520.75, averageFatPercent: 3.9, averageSnfPercent: 8.3, earnedAmount: 76037.5, paidAmount: 50000, reversedAmount: 250.5 },
  { collectionCenterId: 'stub-agg-center-5', name: 'Quiet Valley Center', region: 'Uva', totalVolumeLiters: 0, averageFatPercent: null, averageSnfPercent: null, earnedAmount: 0, paidAmount: 0, reversedAmount: 0 },
]
const AGG_TOTALS = {
  volume: { totalVolumeLiters: 4161.5 },
  quality: { averageFatPercent: 4.15, averageSnfPercent: 8.45 },
  payouts: { earnedAmount: 208075, paidAmount: 140500, reversedAmount: 1750.5 },
}
const AGG_FIELDS = {
  volume: ['totalVolumeLiters'],
  quality: ['averageFatPercent', 'averageSnfPercent'],
  payouts: ['earnedAmount', 'paidAmount', 'reversedAmount'],
}
const AGG_ZERO_TOTALS = {
  volume: { totalVolumeLiters: 0 },
  quality: { averageFatPercent: null, averageSnfPercent: null },
  payouts: { earnedAmount: 0, paidAmount: 0, reversedAmount: 0 },
}

function aggDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const [y, m, d] = text.split('-').map(Number)
  const time = Date.UTC(y, m - 1, d)
  return new Date(time).toISOString().slice(0, 10) === text ? time : null
}

// Strict like the backend: only from, to, page, limit, none repeated; 366 days at most; page >= 1; limit 1..100.
function aggQuery(params) {
  const seen = new Set()
  for (const key of params.keys()) {
    if (!['from', 'to', 'page', 'limit'].includes(key) || seen.has(key)) return null
    seen.add(key)
  }
  const now = new Date()
  const from = params.has('from') ? aggDay(params.get('from')) : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  const to = params.has('to') ? aggDay(params.get('to')) : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)
  if (from === null || to === null || from > to || (to - from) / 86400000 + 1 > 366) return null
  const read = (name, fallback) => (params.has(name) ? (/^\d+$/.test(params.get(name)) ? Number(params.get(name)) : NaN) : fallback)
  const page = read('page', 1)
  const limit = read('limit', 20)
  if (!(page >= 1) || !(limit >= 1 && limit <= 100)) return null
  return { from: new Date(from).toISOString().slice(0, 10), to: new Date(to).toISOString().slice(0, 10), page, limit }
}

function handleAggregate(req, res, url, kind) {
  if (req.headers.authorization !== `Bearer ${AGG_TOKEN}`) {
    return fail(res, req.headers.authorization === `Bearer ${TOKEN}` ? 403 : 401, req.headers.authorization === `Bearer ${TOKEN}` ? 'Insufficient privileges for this action' : 'Invalid or expired authentication token')
  }
  const query = aggQuery(url.searchParams)
  if (!query) return fail(res, 400, 'Invalid request')
  const empty = query.from < '2020-01-01'
  const sorted = [...AGG_CENTERS].sort((a, b) => (a.name === b.name ? (a.collectionCenterId < b.collectionCenterId ? -1 : 1) : a.name < b.name ? -1 : 1))
  const start = (query.page - 1) * query.limit
  const centers = sorted.slice(start, start + query.limit).map((c) => {
    const row = { collectionCenterId: c.collectionCenterId, name: c.name, region: c.region }
    for (const field of AGG_FIELDS[kind]) row[field] = empty ? AGG_ZERO_TOTALS[kind][field] : c[field]
    return row
  })
  return ok(
    res,
    { period: { from: query.from, to: query.to }, ...(empty ? AGG_ZERO_TOTALS[kind] : AGG_TOTALS[kind]), centers },
    { total: sorted.length, page: query.page, limit: query.limit, totalPages: Math.ceil(sorted.length / query.limit) },
  )
}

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

  if (url.pathname === '/api/v1/auth/aggregator/login' && req.method === 'POST') {
    const body = await readJson(req)
    if (typeof body?.username !== 'string' || typeof body?.password !== 'string') return fail(res, 400, 'Invalid request')
    if (body.username === AGG_DEMO.username && body.password === AGG_DEMO.password) {
      return ok(res, {
        token: AGG_TOKEN,
        tokenType: 'Bearer',
        expiresAt: new Date(Date.now() + config.sessionSeconds * 1000).toISOString(),
        role: 'AGGREGATOR_MANAGEMENT',
      })
    }
    return fail(res, 401, 'Invalid credentials')
  }

  for (const kind of ['volume', 'quality', 'payouts']) {
    if (url.pathname === `/api/v1/aggregate/${kind}` && req.method === 'GET') return handleAggregate(req, res, url, kind)
  }

  if (url.pathname === '/api/v1/collection-centers' && req.method === 'GET') {
    if (!authorized(req)) return fail(res, 401, 'Invalid or expired authentication token')
    return ok(res, [CENTER], { total: 1, page: 1, limit: 20, totalPages: 1 })
  }

  if (url.pathname === '/api/v1/farmers' && req.method === 'GET') {
    if (!authorized(req)) return fail(res, 401, 'Invalid or expired authentication token')
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1)
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 20) || 20))
    // Same contract as the backend (ADR-0015 D1): only sort=createdAt, and an EXACT mobile-number search.
    const sort = url.searchParams.get('sort') ?? 'createdAt'
    if (sort !== 'createdAt') return fail(res, 400, 'Invalid request')
    const search = canonicalMobile(url.searchParams.get('search') ?? '')
    const matching = FARMERS.filter((f) => search === '' || f.mobileNumber === search)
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
