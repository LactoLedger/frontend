import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'

// Data minimisation (PDPA): only what the lookup needs. Never the other Farmer fields.
export interface CachedFarmer {
  farmerId: string
  mobileNumber: string
  registrationComplete: boolean
}

export interface FarmerCacheMeta {
  collectionCenterId: string
  refreshedAt: number // epoch milliseconds
}

interface FarmerDB extends DBSchema {
  farmers: { key: string; value: CachedFarmer }
  meta: { key: 'meta'; value: FarmerCacheMeta }
}

// Own database, separate from the auth DB, so later schema versions do not collide.
export const FARMER_DB_NAME = 'lactoledger-farmers'

// One short-lived connection per operation (same approach as the token store).
async function withDb<T>(fn: (db: IDBPDatabase<FarmerDB>) => Promise<T>): Promise<T> {
  const db = await openDB<FarmerDB>(FARMER_DB_NAME, 1, {
    upgrade(upgradeDb) {
      upgradeDb.createObjectStore('farmers', { keyPath: 'farmerId' })
      upgradeDb.createObjectStore('meta')
    },
  })
  try {
    return await fn(db)
  } finally {
    db.close()
  }
}

export const farmerCache = {
  /** All-or-nothing: on any failure the previous cache is kept. */
  replaceAll(collectionCenterId: string, farmers: CachedFarmer[]): Promise<void> {
    return withDb(async (db) => {
      const tx = db.transaction(['farmers', 'meta'], 'readwrite')
      try {
        await tx.objectStore('farmers').clear()
        for (const farmer of farmers) {
          await tx.objectStore('farmers').put({
            farmerId: farmer.farmerId,
            mobileNumber: farmer.mobileNumber,
            registrationComplete: farmer.registrationComplete,
          })
        }
        await tx.objectStore('meta').put({ collectionCenterId, refreshedAt: Date.now() }, 'meta')
        await tx.done
      } catch (error) {
        try {
          tx.abort()
        } catch {
          // already finished or aborted
        }
        await tx.done.catch(() => undefined)
        throw error
      }
    })
  },

  getAll(): Promise<CachedFarmer[]> {
    return withDb((db) => db.getAll('farmers'))
  },

  getMeta(): Promise<FarmerCacheMeta | null> {
    return withDb(async (db) => (await db.get('meta', 'meta')) ?? null)
  },

  clear(): Promise<void> {
    return withDb(async (db) => {
      const tx = db.transaction(['farmers', 'meta'], 'readwrite')
      await Promise.all([tx.objectStore('farmers').clear(), tx.objectStore('meta').clear(), tx.done])
    })
  },

  /**
   * Adds or updates one Farmer, ONLY when a cache for this center already exists (otherwise a
   * later full refresh would not know it is partial). `refreshedAt` stays unchanged.
   */
  upsert(collectionCenterId: string, farmer: CachedFarmer): Promise<void> {
    return withDb(async (db) => {
      const tx = db.transaction(['farmers', 'meta'], 'readwrite')
      const meta = await tx.objectStore('meta').get('meta')
      if (!meta || meta.collectionCenterId !== collectionCenterId) {
        await tx.done
        return
      }
      await tx.objectStore('farmers').put({
        farmerId: farmer.farmerId,
        mobileNumber: farmer.mobileNumber,
        registrationComplete: farmer.registrationComplete,
      })
      await tx.done
    })
  },

  /** The cache for this Collection Center. A cache from another center is cleared and treated as empty. */
  async loadForCenter(
    collectionCenterId: string,
  ): Promise<{ farmers: CachedFarmer[]; meta: FarmerCacheMeta | null }> {
    const meta = await farmerCache.getMeta()
    if (meta && meta.collectionCenterId !== collectionCenterId) {
      await farmerCache.clear()
      return { farmers: [], meta: null }
    }
    return { farmers: meta ? await farmerCache.getAll() : [], meta }
  },
}
