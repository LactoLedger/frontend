// Real-backend smoke test for the Aggregator Management endpoints (REQ-FUNC-AUTH.4). NOT part of `npm run verify`.
// Run it by hand against a LOCAL backend: `npm run smoke:aggregate`. Plain Node (fetch), no dependencies.
// It never prints tokens, passwords or response bodies. The only non-GET calls are the logins and ONE empty-body
// POST to /api/v1/intakes (which must be refused with 403).
import { centerIds, checkAggregate, forbiddenKeys, isLocalHost, sameIds } from './smoke-aggregate.helpers.mjs'

const USAGE = `Usage (all values come from the environment; nothing is read from files):
  SMOKE_API_BASE     required, e.g. http://localhost:8080 (localhost, 127.0.0.1 or [::1] ONLY)
  SMOKE_AGG_USER     required, a LOCAL Aggregator Management account
  SMOKE_AGG_PASS     required
  SMOKE_STAFF_USER   optional, enables the Staff checks
  SMOKE_STAFF_PASS   optional
Provisioning (TBD-18): add a row to aggregator_management_official in a LOCAL database only, with a bcrypt hash
made locally. Never commit it, never use a shared or production database.`

const {
  SMOKE_API_BASE: base,
  SMOKE_AGG_USER: aggUser,
  SMOKE_AGG_PASS: aggPass,
  SMOKE_STAFF_USER: staffUser,
  SMOKE_STAFF_PASS: staffPass,
} = process.env

if (!base || !aggUser || !aggPass) {
  console.error(USAGE)
  process.exit(2)
}
if (!isLocalHost(base)) {
  console.error('Refusing to run: SMOKE_API_BASE must be localhost, 127.0.0.1 or [::1]. This script never targets a shared or remote backend.')
  process.exit(2)
}

const results = []
function check(req, name, ok, detail = '') {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${req}] ${name}${!ok && detail ? ` (${detail})` : ''}`)
}

async function call(method, path, { token, body } = {}) {
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  try {
    const response = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const json = await response.json().catch(() => null)
    return { status: response.status, json }
  } catch {
    return { status: 0, json: null }
  }
}

const REQ = 'REQ-FUNC-AUTH.4'
const KINDS = ['volume', 'quality', 'payouts']

const login = (path, username, password) => call('POST', path, { body: { username, password } })

async function checkAggregates(token) {
  const bodies = {}
  for (const kind of KINDS) {
    const response = await call('GET', `/api/v1/aggregate/${kind}?page=1&limit=100`, { token })
    bodies[kind] = response.json
    const problems = response.status === 200 ? checkAggregate(kind, response.json) : [`status ${response.status}`]
    check(REQ, `GET /aggregate/${kind}: 200 and the contract shape`, problems.length === 0, problems.slice(0, 3).join('; '))
    const leaks = forbiddenKeys(response.json)
    check(REQ, `GET /aggregate/${kind}: no Farmer, Intake, Disbursement, Ledger or Staff key anywhere`, leaks.length === 0, leaks.slice(0, 3).join(', '))
  }
  const ids = KINDS.map((kind) => centerIds(bodies[kind]))
  check(REQ, 'the three responses list the SAME Collection Centers in the same order', sameIds(ids[0], ids[1]) && sameIds(ids[0], ids[2]))
  return bodies
}

async function checkValidationAndAuth(token) {
  const queries = ['farmerId=x', 'collectionCenterId=x', 'page=0', 'limit=101', 'from=2026-13-01', 'from=2026-07-31&to=2026-07-01']
  for (const query of queries) {
    const response = await call('GET', `/api/v1/aggregate/volume?${query}`, { token })
    check(REQ, `?${query} -> 400`, response.status === 400, `status ${response.status}`)
  }
  const none = await call('GET', '/api/v1/aggregate/volume?page=1&limit=20')
  check(REQ, 'no token -> 401', none.status === 401, `status ${none.status}`)
  const garbage = await call('GET', '/api/v1/aggregate/volume?page=1&limit=20', { token: 'not-a-real-token' })
  check(REQ, 'garbage token -> 401', garbage.status === 401, `status ${garbage.status}`)
}

// REQ-FUNC-AUTH.4 Gherkin: the Aggregator token must be refused everywhere else.
async function checkBoundary(token) {
  const calls = [['GET', '/api/v1/farmers?page=1&limit=1'], ['GET', '/api/v1/inquiries?page=1&limit=1'], ['POST', '/api/v1/intakes', {}]]
  for (const [method, path, body] of calls) {
    const response = await call(method, path, { token, body })
    const ok = response.status === 403
    check(REQ, `BOUNDARY: Aggregator token on ${method} ${path.split('?')[0]} -> 403`, ok, ok ? '' : `GOT ${response.status}: THE BOUNDARY IS BROKEN`)
  }
}

async function checkStaff() {
  if (!staffUser || !staffPass) return console.log('SKIP  Staff checks (SMOKE_STAFF_USER / SMOKE_STAFF_PASS not set)')
  const staff = await login('/api/v1/auth/staff/login', staffUser, staffPass)
  const staffToken = staff.json?.data?.token
  check(REQ, 'Staff login for the boundary check', staff.status === 200 && Boolean(staffToken), `status ${staff.status}`)
  if (!staffToken) return
  for (const kind of KINDS) {
    const response = await call('GET', `/api/v1/aggregate/${kind}?page=1&limit=20`, { token: staffToken })
    check(REQ, `Staff token on GET /aggregate/${kind} -> 403`, response.status === 403, `status ${response.status}`)
  }
}

// Totals only, so a person can compare them with a SQL SUM. No per-Center rows.
function printTotals(bodies) {
  const period = bodies.volume?.data?.period
  if (!period) return
  console.log(`\nPeriod ${period.from} to ${period.to} (UTC days). Compare with a SQL SUM over the same period:`)
  console.log(`  total volume (litres): ${bodies.volume.data.totalVolumeLiters}`)
  console.log(`  payout earned:         ${bodies.payouts?.data?.earnedAmount}`)
  console.log(`  disbursed (paid):      ${bodies.payouts?.data?.paidAmount}`)
}

async function main() {
  const good = await login('/api/v1/auth/aggregator/login', aggUser, aggPass)
  const data = good.json?.data
  const loggedIn = good.status === 200 && data?.role === 'AGGREGATOR_MANAGEMENT' && Boolean(data?.token) && Boolean(data?.expiresAt)
  check(REQ, 'Aggregator login: 200, role AGGREGATOR_MANAGEMENT, token and expiresAt present', loggedIn, `status ${good.status}`)
  const bad = await login('/api/v1/auth/aggregator/login', aggUser, `${aggPass}-wrong`)
  check(REQ, 'Aggregator login with a wrong password: 401', bad.status === 401, `status ${bad.status}`)
  if (!loggedIn) return console.log('Cannot continue without an Aggregator token.')
  const bodies = await checkAggregates(data.token)
  await checkValidationAndAuth(data.token)
  await checkBoundary(data.token)
  await checkStaff()
  printTotals(bodies)
}

await main()
const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed} passed, ${failed} failed.`)
process.exit(failed === 0 ? 0 : 1)
