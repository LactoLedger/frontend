import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { server } from '../../../mocks/server'
import { queue } from './queueStore'
import { makeRecord, makeSession } from './queueTestUtils'
import { flushNow } from './queueRunner'
import { realSyncDeps } from './realSyncDeps'

describe('queueRunner (REQ-NF-RELY-5.1)', () => {
  it('repeats a pass that stopped for authentication when another flush was requested meanwhile', async () => {
    // Right after login the first pass can start before the Collection Center is stored.
    server.use(
      http.post('*/api/v1/intakes', () =>
        HttpResponse.json({ success: true, data: { nf: 0, snf: 0, payoutAmount: 0 }, error: null, meta: null }, { status: 201 }),
      ),
    )
    const record = makeRecord()
    await queue.enqueue(record)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const loadSession = vi
      .spyOn(realSyncDeps, 'loadSession')
      .mockImplementationOnce(async () => {
        await gate
        return null
      })
      .mockImplementation(async () => makeSession())

    const first = flushNow()
    const second = flushNow() // arrives while the first pass is still running
    release()
    await Promise.all([first, second])

    expect(loadSession).toHaveBeenCalledTimes(2)
    expect((await queue.get(record.idempotencyKey))?.status).toBe('synced')
  })
})
