import { describe, expect, it } from 'vitest'
import { makeRecord } from './queueTestUtils'
import { clampPage, orderSavedIntakes, pageSavedIntakes } from './savedIntakesPaging'
import type { QueueStatus } from './queueTypes'

const many = (n: number, status: QueueStatus = 'synced') => Array.from({ length: n }, () => makeRecord({ status }))

describe('Saved Intakes ordering (REQ-NF-USAB-4.1)', () => {
  it('puts failed first, then other unsent, then synced, newest first inside each group', () => {
    const syncedNew = makeRecord({ status: 'synced' })
    const pendingOld = makeRecord({ status: 'pending' })
    const failedOld = makeRecord({ status: 'failed' })
    const syncing = makeRecord({ status: 'syncing' })
    const failedNew = makeRecord({ status: 'failed' })
    const syncedOld = makeRecord({ status: 'synced', createdAt: 1 })
    const order = orderSavedIntakes([syncedNew, pendingOld, failedOld, syncing, failedNew, syncedOld])
    expect(order).toEqual([failedNew, failedOld, syncing, pendingOld, syncedNew, syncedOld])
  })

  it('does not change the input', () => {
    const input = [makeRecord({ status: 'synced' }), makeRecord({ status: 'failed' })]
    const copy = [...input]
    orderSavedIntakes(input)
    expect(input).toEqual(copy)
  })
})

describe('Saved Intakes paging (REQ-NF-USAB-4.1)', () => {
  it('handles an empty list: no items, Page 1 of 1', () => {
    const { items, meta } = pageSavedIntakes([], 1, 5)
    expect(items).toEqual([])
    expect(meta).toEqual({ total: 0, page: 1, limit: 5, totalPages: 1 })
  })

  it('shows 5 records on one page', () => {
    const { items, meta } = pageSavedIntakes(many(5), 1, 5)
    expect(items).toHaveLength(5)
    expect(meta).toMatchObject({ total: 5, page: 1, totalPages: 1 })
  })

  it('splits 6 records into 5 + 1', () => {
    const records = many(6)
    expect(pageSavedIntakes(records, 1, 5).items).toHaveLength(5)
    const second = pageSavedIntakes(records, 2, 5)
    expect(second.items).toHaveLength(1)
    expect(second.meta).toMatchObject({ total: 6, page: 2, totalPages: 2 })
  })

  it('splits 12 records into 5 + 5 + 2', () => {
    const records = many(12)
    expect([1, 2, 3].map((p) => pageSavedIntakes(records, p, 5).items.length)).toEqual([5, 5, 2])
    expect(pageSavedIntakes(records, 1, 5).meta.totalPages).toBe(3)
  })

  it('clamps a page past the end (and a page below 1) to the nearest valid page', () => {
    const records = many(12)
    expect(pageSavedIntakes(records, 99, 5).meta.page).toBe(3)
    expect(pageSavedIntakes(records, 99, 5).items).toHaveLength(2)
    expect(pageSavedIntakes(records, 0, 5).meta.page).toBe(1)
    expect(clampPage(4, 0, 5)).toBe(1)
  })

  it('shows every record exactly once across all pages, with failed ones before sent ones', () => {
    const records = [...many(7, 'synced'), ...many(3, 'failed'), ...many(2, 'pending')]
    const seen = [1, 2, 3].flatMap((p) => pageSavedIntakes(records, p, 5).items.map((r) => r.idempotencyKey))
    expect(seen).toHaveLength(12)
    expect(new Set(seen).size).toBe(12)
    expect(new Set(seen)).toEqual(new Set(records.map((r) => r.idempotencyKey)))
    const firstPage = pageSavedIntakes(records, 1, 5).items
    expect(firstPage.slice(0, 3).every((r) => r.status === 'failed')).toBe(true)
  })
})
