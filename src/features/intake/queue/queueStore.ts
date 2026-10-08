import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import { QUEUE_CHANGED_MESSAGE, SYNCED_RETENTION_MS, SYNCING_LEASE_MS } from './queueConfig'
import type { QueueError, QueueResult, QueuedIntake, QueueStatus } from './queueTypes'

// Own database. Never the auth or Farmer DB: the queue survives logout, expiry and cache cleanup.
export const QUEUE_DB_NAME = 'lactoledger-queue'
const CHANNEL_NAME = 'lactoledger-queue'

interface QueueDB extends DBSchema {
  intakes: {
    key: string
    value: QueuedIntake
    indexes: { status: QueueStatus; recordedAt: string }
  }
}

export interface QueueStore {
  enqueue(record: QueuedIntake): Promise<void>
  get(key: string): Promise<QueuedIntake | null>
  list(): Promise<QueuedIntake[]>
  /** Atomic compare-and-set: only a `pending` record, or a `syncing` one whose lease expired. */
  claim(key: string, now: number): Promise<QueuedIntake | null>
  markSynced(key: string, result: QueueResult | null): Promise<QueuedIntake | null>
  markPending(
    key: string,
    options: { error: QueueError; countAttempt: boolean },
  ): Promise<QueuedIntake | null>
  markFailed(key: string, error: QueueError): Promise<QueuedIntake | null>
  retry(key: string): Promise<QueuedIntake | null>
  /** The only deletion path before sending: allowed for `failed` records only. */
  discard(key: string): Promise<void>
  pruneSynced(now: number): Promise<number>
  counts(): Promise<Record<QueueStatus, number>>
  subscribe(listener: () => void): () => void
}

export interface QueueStoreOptions {
  dbName?: string
  clock?: () => number
  useBroadcast?: boolean
}

export function createQueueStore(options: QueueStoreOptions = {}): QueueStore {
  const { dbName = QUEUE_DB_NAME, clock = Date.now, useBroadcast = true } = options
  const listeners = new Set<() => void>()
  let channel: BroadcastChannel | null = null
  let channelTried = false

  async function withDb<T>(fn: (db: IDBPDatabase<QueueDB>) => Promise<T>): Promise<T> {
    const db = await openDB<QueueDB>(dbName, 1, {
      upgrade(upgradeDb) {
        const store = upgradeDb.createObjectStore('intakes', { keyPath: 'idempotencyKey' })
        store.createIndex('status', 'status')
        store.createIndex('recordedAt', 'recordedAt')
      },
    })
    try {
      return await fn(db)
    } finally {
      db.close()
    }
  }

  function notifyLocal() {
    for (const listener of [...listeners]) {
      try {
        listener()
      } catch {
        // a broken listener must not break the queue
      }
    }
  }

  function openChannel() {
    if (channelTried || !useBroadcast) return
    channelTried = true
    try {
      if (typeof BroadcastChannel === 'undefined') return
      channel = new BroadcastChannel(CHANNEL_NAME)
      ;(channel as unknown as { unref?: () => void }).unref?.()
      channel.onmessage = () => notifyLocal()
    } catch {
      channel = null
    }
  }

  function changed() {
    openChannel()
    notifyLocal()
    try {
      channel?.postMessage(QUEUE_CHANGED_MESSAGE)
    } catch {
      // other contexts also learn through reload-on-focus
    }
  }

  // Applies `update` inside one transaction; skipped (null) when `allowed` rejects the current record.
  async function transition(
    key: string,
    allowed: (record: QueuedIntake) => boolean,
    update: (record: QueuedIntake) => QueuedIntake,
  ): Promise<QueuedIntake | null> {
    const result = await withDb(async (db) => {
      const tx = db.transaction('intakes', 'readwrite')
      const record = await tx.store.get(key)
      if (!record || !allowed(record)) {
        await tx.done
        return null
      }
      const next = update(record)
      await tx.store.put(next)
      await tx.done
      return next
    })
    if (result) changed()
    return result
  }

  return {
    async enqueue(record) {
      await withDb(async (db) => {
        await db.add('intakes', record) // rejects when the key exists
      })
      changed()
    },

    async get(key) {
      return withDb(async (db) => (await db.get('intakes', key)) ?? null)
    },

    async list() {
      const all = await withDb((db) => db.getAll('intakes'))
      return all.sort((a, b) =>
        a.recordedAt === b.recordedAt ? a.createdAt - b.createdAt : a.recordedAt < b.recordedAt ? -1 : 1,
      )
    },

    claim(key, now) {
      return transition(
        key,
        (r) =>
          r.status === 'pending' ||
          (r.status === 'syncing' &&
            (r.syncingSince === null || now - r.syncingSince >= SYNCING_LEASE_MS)),
        (r) => ({ ...r, status: 'syncing', syncingSince: now }),
      )
    },

    markSynced(key, result) {
      return transition(
        key,
        (r) => r.status !== 'synced',
        (r) => ({
          ...r,
          status: 'synced',
          syncingSince: null,
          lastError: null,
          syncedAt: clock(),
          result,
        }),
      )
    },

    // A late reply from a stale (lease-expired) sender must not undo a newer outcome.
    markPending(key, { error, countAttempt }) {
      return transition(
        key,
        (r) => r.status === 'syncing',
        (r) => ({
          ...r,
          status: 'pending',
          syncingSince: null,
          lastError: error,
          attempts: r.attempts + (countAttempt ? 1 : 0),
        }),
      )
    },

    markFailed(key, error) {
      return transition(
        key,
        (r) => r.status === 'syncing' || r.status === 'pending',
        (r) => ({ ...r, status: 'failed', syncingSince: null, lastError: error }),
      )
    },

    retry(key) {
      return transition(
        key,
        (r) => r.status === 'failed',
        (r) => ({ ...r, status: 'pending', attempts: 0, syncingSince: null, lastError: null }),
      )
    },

    async discard(key) {
      await withDb(async (db) => {
        const tx = db.transaction('intakes', 'readwrite')
        const record = await tx.store.get(key)
        if (!record) {
          await tx.done
          return
        }
        if (record.status !== 'failed') {
          tx.abort()
          await tx.done.catch(() => undefined)
          throw new Error('Only a failed Intake can be discarded')
        }
        await tx.store.delete(key)
        await tx.done
      })
      changed()
    },

    async pruneSynced(now) {
      const removed = await withDb(async (db) => {
        const tx = db.transaction('intakes', 'readwrite')
        let count = 0
        for (const record of await tx.store.index('status').getAll('synced')) {
          if (record.syncedAt !== null && now - record.syncedAt > SYNCED_RETENTION_MS) {
            await tx.store.delete(record.idempotencyKey)
            count += 1
          }
        }
        await tx.done
        return count
      })
      if (removed > 0) changed()
      return removed
    },

    async counts() {
      const counts: Record<QueueStatus, number> = { pending: 0, syncing: 0, synced: 0, failed: 0 }
      for (const record of await withDb((db) => db.getAll('intakes'))) counts[record.status] += 1
      return counts
    },

    subscribe(listener) {
      openChannel()
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export const queue: QueueStore = createQueueStore()

// Best effort, never blocking, never throwing. Asked once, after the first enqueue.
let persistRequested = false
export function requestPersistentStorage(): void {
  if (persistRequested) return
  persistRequested = true
  try {
    const storage = navigator.storage as { persist?: () => Promise<boolean> } | undefined
    void storage?.persist?.().catch(() => undefined)
  } catch {
    // unsupported
  }
}

export async function isStoragePersisted(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false
  } catch {
    return false
  }
}
