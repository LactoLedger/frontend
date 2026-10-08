import { describe, expect, it, vi } from 'vitest'
import { runSessionEndCleanups } from '../../../auth/sessionCleanup'
import { tokenStore } from '../../../auth/tokenStore'
import '../../farmers/registerSessionCleanup'
import { SYNCED_RETENTION_MS, SYNCING_LEASE_MS } from './queueConfig'
import { createQueueStore, queue } from './queueStore'
import { makeRecord } from './queueTestUtils'

const store = () => createQueueStore({ useBroadcast: false })

describe('queueStore (REQ-NF-RELY-5.2)', () => {
  it('rejects a duplicate idempotency key', async () => {
    const q = store()
    const record = makeRecord()
    await q.enqueue(record)
    await expect(q.enqueue(record)).rejects.toBeDefined()
    expect(await q.list()).toHaveLength(1)
  })

  it('lists in recordedAt order', async () => {
    const q = store()
    const late = makeRecord({ recordedAt: '2026-02-01T00:00:00.000Z' })
    const early = makeRecord({ recordedAt: '2026-01-01T00:00:00.000Z' })
    await q.enqueue(late)
    await q.enqueue(early)
    expect((await q.list()).map((r) => r.idempotencyKey)).toEqual([early.idempotencyKey, late.idempotencyKey])
  })

  it('lets exactly one of two concurrent claims win', async () => {
    const q = store()
    const record = makeRecord()
    await q.enqueue(record)
    const results = await Promise.all([q.claim(record.idempotencyKey, 1000), q.claim(record.idempotencyKey, 1000)])
    expect(results.filter((r) => r !== null)).toHaveLength(1)
    expect((await q.get(record.idempotencyKey))?.status).toBe('syncing')
  })

  it('does not claim a live lease but reclaims an expired one with the SAME key', async () => {
    const q = store()
    const record = makeRecord()
    await q.enqueue(record)
    await q.claim(record.idempotencyKey, 1000)
    expect(await q.claim(record.idempotencyKey, 1000 + SYNCING_LEASE_MS - 1)).toBeNull()
    const reclaimed = await q.claim(record.idempotencyKey, 1000 + SYNCING_LEASE_MS)
    expect(reclaimed?.idempotencyKey).toBe(record.idempotencyKey)
    expect(reclaimed?.syncingSince).toBe(1000 + SYNCING_LEASE_MS)
  })

  it('moves through the transitions and keeps the key', async () => {
    const q = store()
    const record = makeRecord()
    const key = record.idempotencyKey
    await q.enqueue(record)
    await q.claim(key, 1)
    expect((await q.markPending(key, { error: { code: 503, message: 'x' }, countAttempt: true }))?.attempts).toBe(1)
    await q.claim(key, 2)
    expect((await q.markPending(key, { error: { code: 'network', message: 'x' }, countAttempt: false }))?.attempts).toBe(1)
    await q.claim(key, 3)
    expect((await q.markFailed(key, { code: 404, message: 'nope' }))?.status).toBe('failed')
    const retried = await q.retry(key)
    expect(retried).toMatchObject({ status: 'pending', attempts: 0, lastError: null, idempotencyKey: key })
    await q.claim(key, 4)
    const synced = await q.markSynced(key, { nf: '1', snf: 2, payoutAmount: '3' })
    expect(synced).toMatchObject({ status: 'synced', result: { nf: '1', snf: 2, payoutAmount: '3' } })
  })

  it('ignores a late outcome from a stale sender once the record is synced', async () => {
    const q = store()
    const record = makeRecord()
    await q.enqueue(record)
    await q.claim(record.idempotencyKey, 1)
    await q.markSynced(record.idempotencyKey, null)
    expect(await q.markPending(record.idempotencyKey, { error: { code: 500, message: 'x' }, countAttempt: true })).toBeNull()
    expect((await q.get(record.idempotencyKey))?.status).toBe('synced')
  })

  it('discard is allowed only for failed records', async () => {
    const q = store()
    const pending = makeRecord()
    const syncing = makeRecord({ status: 'syncing', syncingSince: 1 })
    const synced = makeRecord({ status: 'synced', syncedAt: 1 })
    const failed = makeRecord({ status: 'failed' })
    for (const r of [pending, syncing, synced, failed]) await q.enqueue(r)
    for (const r of [pending, syncing, synced]) {
      await expect(q.discard(r.idempotencyKey)).rejects.toThrow()
    }
    await q.discard(failed.idempotencyKey)
    expect(await q.list()).toHaveLength(3)
  })

  it('prunes only synced records older than the retention', async () => {
    const q = store()
    const now = 10 * SYNCED_RETENTION_MS
    const old = makeRecord({ status: 'synced', syncedAt: now - SYNCED_RETENTION_MS - 1 })
    const fresh = makeRecord({ status: 'synced', syncedAt: now - 1000 })
    const pending = makeRecord({ createdAt: 1 })
    for (const r of [old, fresh, pending]) await q.enqueue(r)
    expect(await q.pruneSynced(now)).toBe(1)
    expect((await q.list()).map((r) => r.idempotencyKey).sort()).toEqual(
      [fresh.idempotencyKey, pending.idempotencyKey].sort(),
    )
    expect(await q.counts()).toEqual({ pending: 1, syncing: 0, synced: 1, failed: 0 })
  })

  it('notifies subscribers on every mutation and can unsubscribe', async () => {
    const q = store()
    const listener = vi.fn()
    const off = q.subscribe(listener)
    const record = makeRecord()
    await q.enqueue(record)
    await q.claim(record.idempotencyKey, 1)
    expect(listener).toHaveBeenCalledTimes(2)
    off()
    await q.markSynced(record.idempotencyKey, null)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('survives the session-end cleanups and clearAuth (queue outlives logout)', async () => {
    const record = makeRecord()
    await queue.enqueue(record)
    await tokenStore.saveSession({ token: 't', role: 'COLLECTION_CENTER_ADMIN', expiresAt: new Date(Date.now() + 1e6).toISOString() })
    await runSessionEndCleanups()
    await tokenStore.clearAuth()
    expect((await queue.list()).map((r) => r.idempotencyKey)).toEqual([record.idempotencyKey])
  })
})
