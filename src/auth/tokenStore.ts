import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import type { CollectionCenter } from '../api/types'

export interface StoredSession {
  token: string
  role: string
  expiresAt: string // ISO-8601 UTC from the login response (TBD-06: never hardcode a duration)
}

/**
 * Persists the Staff/Admin session and the cached own Collection Center.
 *
 * Trade-off: the token is readable by any script running in this origin, so an XSS bug
 * exposes it (same exposure as localStorage). IndexedDB is chosen because the Stage 3
 * Service Worker cannot read localStorage or memory and must send the Bearer token during
 * Background Sync. Swapping the implementation is a one-file change (this file).
 *
 * Logout clears ONLY these auth records. The Intake queue of later stages lives in a
 * separate store and must survive logout.
 */
export interface TokenStore {
  load(): Promise<{ session: StoredSession | null; center: CollectionCenter | null }>
  saveSession(session: StoredSession): Promise<void>
  saveCenter(center: CollectionCenter): Promise<void>
  clearAuth(): Promise<void>
  /** Synchronous read of the in-memory cache, for attaching the Bearer header. */
  peekToken(): string | null
}

interface AuthDB extends DBSchema {
  auth: { key: 'session' | 'center'; value: StoredSession | CollectionCenter }
}

export const AUTH_DB_NAME = 'lactoledger-auth'

// One short-lived connection per operation: no stale handle if the database is deleted or upgraded elsewhere.
async function withDb<T>(fn: (db: IDBPDatabase<AuthDB>) => Promise<T>): Promise<T> {
  const db = await openDB<AuthDB>(AUTH_DB_NAME, 1, {
    upgrade(upgradeDb) {
      upgradeDb.createObjectStore('auth')
    },
  })
  try {
    return await fn(db)
  } finally {
    db.close()
  }
}

function createIndexedDbTokenStore(): TokenStore {
  let cache: StoredSession | null = null

  return {
    load: () =>
      withDb(async (db) => {
        const session = ((await db.get('auth', 'session')) as StoredSession | undefined) ?? null
        const center = ((await db.get('auth', 'center')) as CollectionCenter | undefined) ?? null
        cache = session
        return { session, center }
      }),
    saveSession: (session) =>
      withDb(async (db) => {
        await db.put('auth', session, 'session')
        cache = session // only after the write succeeded
      }),
    saveCenter: (center) =>
      withDb(async (db) => {
        await db.put('auth', center, 'center')
      }),
    clearAuth: () => {
      cache = null // forget the token even if storage is unavailable
      return withDb(async (db) => {
        const tx = db.transaction('auth', 'readwrite')
        await Promise.all([tx.store.delete('session'), tx.store.delete('center'), tx.done])
      })
    },
    peekToken: () => cache?.token ?? null,
  }
}

export const tokenStore: TokenStore = createIndexedDbTokenStore()
