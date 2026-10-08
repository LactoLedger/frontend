import * as fc from 'fast-check'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { createApiError } from '../../../api/errors'
import type { IntakeRecord } from '../../../api/types'
import { server } from '../../../mocks/server'
import { MAX_SERVER_ERROR_ATTEMPTS, SYNCING_LEASE_MS } from './queueConfig'
import { createQueueStore } from './queueStore'
import type { QueueStore } from './queueStore'
import { makeRecord, makeSession } from './queueTestUtils'
import { sendIntake } from './sendIntake'
import { flushOne, flushQueue } from './syncEngine'
import type { SyncDeps, SyncSession } from './syncEngine'

const INTAKES = '*/api/v1/intakes'
let dbCounter = 0
const newStore = () => createQueueStore({ useBroadcast: false, dbName: `engine-test-${(dbCounter += 1)}` })

function realDeps(queue: QueueStore, session: SyncSession | null = makeSession(), now = () => Date.now()): SyncDeps {
  return { queue, loadSession: async () => session, send: sendIntake, now }
}

const created = (record: Record<string, unknown> = { nf: 0, snf: 0, payoutAmount: 0 }) =>
  HttpResponse.json({ success: true, data: record, error: null, meta: null }, { status: 201 })

const status = (code: number) => HttpResponse.json({ success: false, error: 'server text' }, { status: code })

describe('syncEngine (REQ-NF-RELY-5.1, REQ-NF-RELY-5.2)', () => {
  it('sends three offline Intakes exactly once each with the right headers and ends synced', async () => {
    const queue = newStore()
    const records = [makeRecord(), makeRecord(), makeRecord()]
    for (const r of records) await queue.enqueue(r)
    const seen: { key: string | null; at: string | null; auth: string | null }[] = []
    server.use(
      http.post(INTAKES, ({ request }) => {
        seen.push({
          key: request.headers.get('Idempotency-Key'),
          at: request.headers.get('X-Recorded-At'),
          auth: request.headers.get('Authorization'),
        })
        return created()
      }),
    )
    const summary = await flushQueue(realDeps(queue))
    expect(summary).toMatchObject({ synced: 3, failed: 0, pending: 0, held: 0, stoppedBecause: 'done' })
    expect(seen).toEqual(
      records.map((r) => ({ key: r.idempotencyKey, at: r.recordedAt, auth: 'Bearer mock-token' })),
    )
    expect((await queue.list()).every((r) => r.status === 'synced')).toBe(true)
    await flushQueue(realDeps(queue))
    expect(seen).toHaveLength(3) // nothing is sent twice
  })

  it('sends the stored strings as exact numbers in the body', async () => {
    const queue = newStore()
    await queue.enqueue(makeRecord({ volumeLiters: '12345678.90', lr: '1234.56', fatPercent: '99.99' }))
    let body: Record<string, unknown> = {}
    server.use(
      http.post(INTAKES, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return created()
      }),
    )
    await flushQueue(realDeps(queue))
    expect(body).toMatchObject({ volumeLiters: 12345678.9, lr: 1234.56, fatPercent: 99.99 })
  })

  it('stops the pass on a network error and leaves everything pending with the same keys', async () => {
    const queue = newStore()
    const records = [makeRecord(), makeRecord()]
    for (const r of records) await queue.enqueue(r)
    let calls = 0
    server.use(
      http.post(INTAKES, () => {
        calls += 1
        return HttpResponse.error()
      }),
    )
    const summary = await flushQueue(realDeps(queue))
    expect(summary.stoppedBecause).toBe('network')
    expect(calls).toBe(1)
    const list = await queue.list()
    expect(list.map((r) => [r.idempotencyKey, r.status, r.attempts])).toEqual(
      records.map((r) => [r.idempotencyKey, 'pending', 0]),
    )
  })

  it('stops on 401 without counting an attempt', async () => {
    const queue = newStore()
    for (const r of [makeRecord(), makeRecord()]) await queue.enqueue(r)
    server.use(http.post(INTAKES, () => status(401)))
    const summary = await flushQueue(realDeps(queue))
    expect(summary.stoppedBecause).toBe('auth-required')
    expect((await queue.list()).map((r) => [r.status, r.attempts])).toEqual([['pending', 0], ['pending', 0]])
  })

  it.each([
    [400, 'The measurements were not accepted.'],
    [404, 'Farmer not found or consent not recorded.'],
    [403, 'This Intake belongs to a different Collection Center.'],
    [409, 'The server did not accept this Intake.'],
  ])('fails a %i immediately with a plain message, then only retries on request', async (code, message) => {
    const queue = newStore()
    const record = makeRecord()
    await queue.enqueue(record)
    let calls = 0
    server.use(
      http.post(INTAKES, () => {
        calls += 1
        return status(code)
      }),
    )
    const deps = realDeps(queue)
    expect((await flushQueue(deps)).failed).toBe(1)
    const failed = await queue.get(record.idempotencyKey)
    expect(failed).toMatchObject({ status: 'failed', lastError: { code, message } })
    expect(JSON.stringify(failed)).not.toContain('server text') // never the server's wording
    await flushQueue(deps)
    expect(calls).toBe(1)
    await queue.retry(record.idempotencyKey)
    await flushQueue(deps)
    expect(calls).toBe(2)
  })

  it('fails a record after five server errors while later records are still sent', async () => {
    const queue = newStore()
    const bad = makeRecord()
    const good = makeRecord()
    await queue.enqueue(bad)
    await queue.enqueue(good)
    server.use(
      http.post(INTAKES, async ({ request }) =>
        request.headers.get('Idempotency-Key') === bad.idempotencyKey ? status(503) : created(),
      ),
    )
    const deps = realDeps(queue)
    for (let i = 1; i < MAX_SERVER_ERROR_ATTEMPTS; i++) {
      await flushQueue(deps)
      expect((await queue.get(bad.idempotencyKey))?.status).toBe('pending')
      expect((await queue.get(bad.idempotencyKey))?.attempts).toBe(i)
    }
    expect((await queue.get(good.idempotencyKey))?.status).toBe('synced')
    const last = await flushQueue(deps)
    expect(last.failed).toBe(1)
    expect(await queue.get(bad.idempotencyKey)).toMatchObject({
      status: 'failed',
      lastError: { message: 'The server could not accept this Intake. Try again later.' },
    })
  })

  it('treats a 2xx with an unparsable body as synced and never retries it', async () => {
    const queue = newStore()
    const record = makeRecord()
    await queue.enqueue(record)
    let calls = 0
    server.use(
      http.post(INTAKES, () => {
        calls += 1
        return new HttpResponse('<html>not json</html>', { status: 201 })
      }),
    )
    const deps = realDeps(queue)
    await flushQueue(deps)
    expect(await queue.get(record.idempotencyKey)).toMatchObject({ status: 'synced', result: null })
    await flushQueue(deps)
    expect(calls).toBe(1)
  })

  it('stores the server values as received', async () => {
    const queue = newStore()
    const record = makeRecord()
    await queue.enqueue(record)
    server.use(http.post(INTAKES, () => created({ nf: '1.50', snf: 2, payoutAmount: '00123.4500' })))
    await flushQueue(realDeps(queue))
    expect((await queue.get(record.idempotencyKey))?.result).toEqual({ nf: '1.50', snf: 2, payoutAmount: '00123.4500' })
  })

  it('holds records of another Collection Center: not sent, not failed, not dropped', async () => {
    const queue = newStore()
    const other = makeRecord({ collectionCenterId: 'other-center' })
    const mine = makeRecord()
    await queue.enqueue(other)
    await queue.enqueue(mine)
    const keys: (string | null)[] = []
    server.use(
      http.post(INTAKES, ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'))
        return created()
      }),
    )
    const summary = await flushQueue(realDeps(queue))
    expect(summary).toMatchObject({ synced: 1, held: 1 })
    expect(keys).toEqual([mine.idempotencyKey])
    expect(await queue.get(other.idempotencyKey)).toMatchObject({ status: 'pending', attempts: 0 })
  })

  it.each([
    ['no session', null],
    ['an expired session', makeSession({ expiresAt: new Date(Date.now() - 1000).toISOString() })],
    ['an unknown center', makeSession({ collectionCenterId: '' })],
  ])('changes nothing with %s', async (_name, session) => {
    const queue = newStore()
    const record = makeRecord()
    await queue.enqueue(record)
    const send = vi.fn()
    const summary = await flushQueue({ queue, loadSession: async () => session, send, now: Date.now })
    expect(summary.stoppedBecause).toBe('auth-required')
    expect(send).not.toHaveBeenCalled()
    expect(await queue.get(record.idempotencyKey)).toEqual(record)
  })

  it('treats an unexpected thrown error as network, never failed, never dropped', async () => {
    const queue = newStore()
    const record = makeRecord()
    await queue.enqueue(record)
    const send = vi.fn().mockRejectedValue(new TypeError('weird'))
    const summary = await flushQueue({ queue, loadSession: async () => makeSession(), send, now: Date.now })
    expect(summary.stoppedBecause).toBe('network')
    expect((await queue.get(record.idempotencyKey))?.status).toBe('pending')
  })

  it('flushOne returns the created record', async () => {
    const queue = newStore()
    const record = makeRecord()
    await queue.enqueue(record)
    server.use(http.post(INTAKES, () => created({ nf: 9, snf: 8, payoutAmount: 7 })))
    const result = await flushOne(realDeps(queue), record.idempotencyKey)
    expect(result.state?.status).toBe('synced')
    expect(result.record).toMatchObject({ nf: 9, snf: 8, payoutAmount: 7 })
  })
})

// ---- REQ-NF-RELY-5.2: model-based property test ----------------------------------------

type Outcome = 'ok' | 'net-before' | 'lost-after-commit' | '5xx' | '401'
type Step =
  | { kind: 'flush'; outcomes: Outcome[] }
  | { kind: 'crash'; index: number }
  | { kind: 'tick' }

const outcome = fc.constantFrom<Outcome>('ok', 'net-before', 'lost-after-commit', '5xx', '401')
const step: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ kind: fc.constant('flush' as const), outcomes: fc.array(outcome, { minLength: 1, maxLength: 6 }) }),
  fc.record({ kind: fc.constant('crash' as const), index: fc.nat(10) }),
  fc.constant({ kind: 'tick' as const }),
)

describe('exactly-once model (REQ-NF-RELY-5.2)', () => {
  it('every Intake is created exactly once on the server, under any schedule of failures', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 4 }), fc.array(step, { maxLength: 8 }), async (n, steps) => {
        const queue = newStore()
        const records = Array.from({ length: n }, () => makeRecord())
        for (const r of records) await queue.enqueue(r)
        const enqueuedKeys = new Set(records.map((r) => r.idempotencyKey))

        // Fake server with the PROPOSED idempotency semantics.
        const committed = new Map<string, IntakeRecord>()
        const keysSeen = new Set<string>()
        let script: Outcome[] = []
        let scriptIndex = 0
        let reliable = false
        let clock = Date.now()

        const send: SyncDeps['send'] = async (record) => {
          keysSeen.add(record.idempotencyKey)
          const next: Outcome = reliable ? 'ok' : (script[scriptIndex++ % Math.max(script.length, 1)] ?? 'ok')
          const commit = () => {
            if (!committed.has(record.idempotencyKey)) {
              committed.set(record.idempotencyKey, { nf: 0, snf: 0, payoutAmount: 0 })
            }
            return committed.get(record.idempotencyKey) as IntakeRecord
          }
          if (next === 'net-before') throw createApiError('network')
          if (next === '5xx') throw createApiError('http', 503)
          if (next === '401') throw createApiError('http', 401)
          const result = commit()
          if (next === 'lost-after-commit') throw createApiError('network')
          return { record: result }
        }
        const deps: SyncDeps = { queue, loadSession: async () => makeSession(), send, now: () => clock }

        for (const s of steps) {
          if (s.kind === 'flush') {
            script = s.outcomes
            scriptIndex = 0
            await flushQueue(deps)
          } else if (s.kind === 'crash') {
            // a sender died in the middle of `syncing`
            await queue.claim(records[s.index % n].idempotencyKey, clock)
          } else {
            clock += SYNCING_LEASE_MS + 1
          }
        }

        // The server becomes reliable: everything must settle.
        reliable = true
        clock += SYNCING_LEASE_MS + 1
        for (let i = 0; i < 20; i++) {
          await flushQueue(deps)
          const counts = await queue.counts()
          if (counts.pending + counts.syncing === 0) break
          clock += SYNCING_LEASE_MS + 1
        }

        const list = await queue.list()
        expect(list).toHaveLength(n) // none disappeared
        expect(new Set(list.map((r) => r.idempotencyKey))).toEqual(enqueuedKeys) // keys never change
        for (const key of keysSeen) expect(enqueuedKeys.has(key)).toBe(true)
        for (const r of list) {
          // synced means created once on the server. A record that failed after five 5xx replies stays
          // visible for the Staff member (a later "Try again" replays safely with the same key).
          if (r.status === 'synced') expect(committed.has(r.idempotencyKey)).toBe(true)
          expect(['synced', 'failed']).toContain(r.status)
          if (r.status === 'failed') expect(typeof r.lastError?.code === 'number' && r.lastError.code >= 500).toBe(true)
        }
      }),
      { numRuns: 40 },
    )
  }, 120_000)
})
