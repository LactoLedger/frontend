import { describe, expect, it, vi } from 'vitest'
import type { FlushSummary } from './syncEngine'
import { handleIntakeSync, notifyWindowClients } from './swSync'

const summary = (overrides: Partial<FlushSummary>): FlushSummary => ({
  synced: 0,
  failed: 0,
  pending: 0,
  held: 0,
  stoppedBecause: 'done',
  ...overrides,
})

const run = (result: FlushSummary) => {
  const notifyClients = vi.fn().mockResolvedValue(undefined)
  const promise = handleIntakeSync({ flush: async () => result, notifyClients })
  return { promise, notifyClients }
}

describe('handleIntakeSync (REQ-NF-RELY-5.1)', () => {
  it('throws on a network stop so the browser reschedules the sync', async () => {
    const { promise, notifyClients } = run(summary({ stoppedBecause: 'network', pending: 2 }))
    await expect(promise).rejects.toThrow()
    expect(notifyClients).toHaveBeenCalledTimes(1)
  })

  it('throws when a retryable error left records pending', async () => {
    await expect(run(summary({ pending: 1 })).promise).rejects.toThrow()
  })

  it('resolves on auth-required (retrying cannot help) and still notifies', async () => {
    const { promise, notifyClients } = run(summary({ stoppedBecause: 'auth-required', pending: 3 }))
    await expect(promise).resolves.toBeUndefined()
    expect(notifyClients).toHaveBeenCalledTimes(1)
  })

  it('resolves when everything was sent', async () => {
    const { promise, notifyClients } = run(summary({ synced: 2 }))
    await expect(promise).resolves.toBeUndefined()
    expect(notifyClients).toHaveBeenCalledTimes(1)
  })

  it('notifies even when the flush itself throws', async () => {
    const notifyClients = vi.fn().mockResolvedValue(undefined)
    await expect(
      handleIntakeSync({ flush: async () => Promise.reject(new Error('boom')), notifyClients }),
    ).rejects.toThrow('boom')
    expect(notifyClients).toHaveBeenCalledTimes(1)
  })

  it('posts the queue-changed message to every window client', async () => {
    const a = { postMessage: vi.fn() }
    const b = { postMessage: vi.fn() }
    const matchAll = vi.fn().mockResolvedValue([a, b])
    await notifyWindowClients({ matchAll })
    expect(matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: true })
    expect(a.postMessage).toHaveBeenCalledWith({ type: 'intake-queue-changed' })
    expect(b.postMessage).toHaveBeenCalledWith({ type: 'intake-queue-changed' })
  })
})
