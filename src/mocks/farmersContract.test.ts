import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setTokenGetter } from '../api/http'
import { listFarmers } from '../api/farmersApi'
import { MOCK_FARMERS, canonicalMobile } from './handlers'

// The MSW handler must keep following GET /api/v1/farmers (SRS 4.3.4, ADR-0015 D1; TBD-37 open).
describe('mock GET /api/v1/farmers contract', () => {
  const target = MOCK_FARMERS[7].mobileNumber // 0771234007-style number
  beforeEach(() => setTokenGetter(() => 'mock-token'))
  afterEach(() => setTokenGetter(() => null))

  const international = `94${target.slice(1)}`

  it('rejects any sort other than createdAt', async () => {
    await expect(listFarmers({ sort: 'mobileNumber' as never })).rejects.toBeDefined()
    await expect(listFarmers({ sort: 'createdAt' })).resolves.toBeDefined()
  })

  it('matches the search exactly, never by prefix', async () => {
    expect((await listFarmers({ search: target.slice(0, 8) })).data).toHaveLength(0)
    expect((await listFarmers({ search: target.slice(-4) })).data).toHaveLength(0)
    const exact = await listFarmers({ search: target })
    expect(exact.data.map((f) => f.mobileNumber)).toEqual([target])
  })

  it.each([
    ['international form', international],
    ['leading plus', `+${international}`],
    ['spaces', `${target.slice(0, 3)} ${target.slice(3, 6)} ${target.slice(6)}`],
    ['hyphens', `${target.slice(0, 3)}-${target.slice(3)}`],
  ])('normalises the search: %s', async (_name, search) => {
    const found = await listFarmers({ search })
    expect(found.data.map((f) => f.mobileNumber)).toEqual([target])
  })

  it('canonicalMobile treats 0XXXXXXXXX and 94XXXXXXXXX as equal', () => {
    expect(canonicalMobile('+94 77-123 4007')).toBe('0771234007')
    expect(canonicalMobile('0771234007')).toBe('0771234007')
  })
})
