// Pure helpers of scripts/smoke-aggregate.mjs (REQ-FUNC-AUTH.4). No network, no environment: unit tested in
// src/scripts/smokeAggregate.REQ-FUNC-AUTH.4.test.ts. Not bundled into the app.

/** The smoke script only talks to a backend on this machine. */
export function isLocalHost(apiBase) {
  try {
    const { hostname } = new URL(apiBase)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  } catch {
    return false
  }
}

const FORBIDDEN_KEY = /farmer|intake|disbursement|ledger|staff|mobile|bank|account|proof|reason/i

/** Every key, at any depth, that names an individual or a record. `collectionCenterId` is the one allowed id. */
export function forbiddenKeys(value, path = '') {
  if (Array.isArray(value)) return value.flatMap((item, index) => forbiddenKeys(item, `${path}[${index}]`))
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, child]) => {
    const here = path ? `${path}.${key}` : key
    const own = key !== 'collectionCenterId' && FORBIDDEN_KEY.test(key) ? [here] : []
    return [...own, ...forbiddenKeys(child, here)]
  })
}

export const isDay = (text) => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text)
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

const FIELDS = {
  volume: { required: ['totalVolumeLiters'], nullable: [] },
  quality: { required: [], nullable: ['averageFatPercent', 'averageSnfPercent'] },
  payouts: { required: ['earnedAmount', 'paidAmount', 'reversedAmount'], nullable: [] },
}

function checkValue(label, value, nullable) {
  if (value === null) return nullable ? [] : [`${label} is null`]
  return isNumber(value) ? [] : [`${label} is not a JSON number`]
}

/** The shape one aggregate response must have. Returns a list of problems (empty = fine). */
export function checkAggregate(kind, body) {
  const problems = []
  if (body === null || typeof body !== 'object') return ['body is not an object']
  if (body.success !== true) problems.push('success is not true')
  if (body.error !== null) problems.push('error is not null')
  const meta = body.meta
  for (const key of ['total', 'page', 'limit', 'totalPages']) {
    if (!meta || !Number.isInteger(meta[key])) problems.push(`meta.${key} is not an integer`)
  }
  const data = body.data
  if (!data || typeof data !== 'object') return [...problems, 'data is missing']
  if (!isDay(data.period?.from) || !isDay(data.period?.to)) problems.push('data.period.from/to are not yyyy-MM-dd')
  if (!Array.isArray(data.centers)) return [...problems, 'data.centers is not an array']
  const { required, nullable } = FIELDS[kind]
  for (const field of required) problems.push(...checkValue(`data.${field}`, data[field], false))
  for (const field of nullable) problems.push(...checkValue(`data.${field}`, data[field], true))
  data.centers.forEach((center, index) => {
    if (typeof center.collectionCenterId !== 'string') problems.push(`centers[${index}].collectionCenterId missing`)
    if (typeof center.name !== 'string' || typeof center.region !== 'string') problems.push(`centers[${index}] name/region missing`)
    for (const field of required) problems.push(...checkValue(`centers[${index}].${field}`, center[field], false))
    for (const field of nullable) problems.push(...checkValue(`centers[${index}].${field}`, center[field], true))
  })
  return problems
}

/** The ids of the Centers, in the order received. */
export const centerIds = (body) => (body?.data?.centers ?? []).map((center) => center.collectionCenterId)

export function sameIds(first, second) {
  return first.length === second.length && first.every((id, index) => id === second[index])
}
