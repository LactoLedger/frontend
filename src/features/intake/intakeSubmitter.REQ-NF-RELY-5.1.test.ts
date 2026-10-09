import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApiError } from '../../api/errors'
import { createQueueStore } from './queue/queueStore'
import { makeSession } from './queue/queueTestUtils'
import type { SyncDeps } from './queue/syncEngine'
import { saveIntake } from './intakeSubmitter'
import type { IntakeFormValues } from './intakeValidation'

const CENTER = { collectionCenterId: 'mock-center-1', name: 'Demo', region: 'Central' }
const VALUES: IntakeFormValues = {
  farmer: { farmerId: '00000000-0000-4000-8000-000000000042', mobileNumber: '0771234007' },
  volume: '20',
  lr: '28',
  fat: '4.5',
}
let dbCounter = 0
const newStore = () => createQueueStore({ useBroadcast: false, dbName: `save-test-${(dbCounter += 1)}` })

function deps(send: SyncDeps['send'], queue = newStore()): SyncDeps {
  return { queue, loadSession: async () => makeSession(), send, now: Date.now }
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
}
afterEach(() => setOnline(true))

describe('saveIntake: queue-first (REQ-NF-RELY-5.1, REQ-NF-RELY-5.2)', () => {
  it('stores the record BEFORE the first network call, with the minimised fields', async () => {
    const d = deps(vi.fn())
    let recordAtSendTime = null
    d.send = async (record) => {
      recordAtSendTime = await d.queue.get(record.idempotencyKey)
      return { record: { nf: 0, snf: 0, payoutAmount: 0 } }
    }
    await saveIntake(VALUES, CENTER, d)
    expect(recordAtSendTime).toMatchObject({
      status: 'syncing',
      farmerLabel: '4007',
      volumeLiters: '20',
      lr: '28',
      fatPercent: '4.5',
      attempts: 0,
    })
    const [stored] = await d.queue.list()
    expect(JSON.stringify(stored)).not.toContain('0771234007') // only the last 4 digits are kept
    expect(stored.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/)
    expect(new Date(stored.recordedAt).toISOString()).toBe(stored.recordedAt)
  })

  it('returns not-saved and sends nothing when the write fails', async () => {
    const send = vi.fn()
    const d = deps(send)
    d.queue = { ...d.queue, enqueue: vi.fn().mockRejectedValue(new Error('quota')) }
    expect(await saveIntake(VALUES, CENTER, d)).toEqual({ status: 'not-saved' })
    expect(send).not.toHaveBeenCalled()
  })

  it('shows the server values when online and created', async () => {
    const record = { nf: '1.50', snf: 2, payoutAmount: '3.00' }
    const d = deps(async () => ({ record }))
    expect(await saveIntake(VALUES, CENTER, d)).toEqual({ status: 'created', record })
    expect((await d.queue.list())[0].status).toBe('synced')
  })

  it('reports an unreadable 2xx as created-unreadable', async () => {
    const d = deps(async () => {
      throw createApiError('parse', 201)
    })
    expect(await saveIntake(VALUES, CENTER, d)).toEqual({ status: 'created-unreadable' })
  })

  it('sends nothing offline and returns queued', async () => {
    setOnline(false)
    const send = vi.fn()
    const d = deps(send)
    expect(await saveIntake(VALUES, CENTER, d)).toEqual({ status: 'queued', reason: 'offline' })
    expect(send).not.toHaveBeenCalled()
    expect((await d.queue.list())[0].status).toBe('pending')
  })

  it.each([
    [400, null],
    [404, 'farmer'],
    [403, null],
  ])('hands a %i back to the form and discards the record', async (code, field) => {
    const d = deps(async () => {
      throw createApiError('http', code)
    })
    expect(await saveIntake(VALUES, CENTER, d)).toEqual({ status: 'rejected', httpStatus: code, field })
    expect(await d.queue.list()).toEqual([])
  })

  it.each([
    ['network', createApiError('network'), 'retry'],
    ['401', createApiError('http', 401), 'auth'],
    ['503', createApiError('http', 503), 'retry'],
  ])('keeps the record queued on %s', async (_name, error, reason) => {
    const d = deps(async () => {
      throw error
    })
    expect(await saveIntake(VALUES, CENTER, d)).toEqual({ status: 'queued', reason })
    expect((await d.queue.list())[0]).toMatchObject({ status: 'pending' })
  })

  it('creates one record per call with a distinct key', async () => {
    const d = deps(async () => {
      throw createApiError('network')
    })
    await saveIntake(VALUES, CENTER, d)
    await saveIntake(VALUES, CENTER, d)
    const keys = (await d.queue.list()).map((r) => r.idempotencyKey)
    expect(new Set(keys).size).toBe(2)
  })
})

describe('saveIntake: expired session (REQ-FUNC-AUTH.5, grace mode)', () => {
  it("returns { status: 'queued', reason: 'auth' } and sends nothing when the session is unusable", async () => {
    const send = vi.fn()
    const d = deps(send)
    d.loadSession = async () => makeSession({ expiresAt: new Date(Date.now() - 1000).toISOString() })
    expect(await saveIntake(VALUES, CENTER, d)).toEqual({ status: 'queued', reason: 'auth' })
    expect(send).not.toHaveBeenCalled()
    expect((await d.queue.list())[0].status).toBe('pending')
  })
})
