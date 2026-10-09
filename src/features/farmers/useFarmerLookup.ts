import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../auth/useAuth'
import { describeApiError } from '../../api/errors'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import type { CachedFarmer } from './farmerCache'
import { farmerCache } from './farmerCache'
import './registerSessionCleanup'
import { refreshFarmerCache } from './refreshFarmerCache'

export const FARMER_CACHE_MAX_AGE_MS = 10 * 60 * 1000

export type FarmerLookupStatus = 'loading' | 'ready' | 'refreshing' | 'empty-offline' | 'error'

interface CacheState {
  loaded: boolean
  farmers: CachedFarmer[]
  refreshedAt: number | null
}

// Never blocks the form: the cache is read first, refreshes run in the background.
export function useFarmerLookup(collectionCenterId: string | null) {
  const online = useOnlineStatus()
  const { limited } = useAuth() // expired session: the cache is read-only, no API calls
  const [cache, setCache] = useState<CacheState>({ loaded: false, farmers: [], refreshedAt: null })
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const wasOffline = useRef(false)

  const reload = useCallback(async (centerId: string) => {
    const { farmers, meta } = await farmerCache.loadForCenter(centerId)
    setCache({ loaded: true, farmers, refreshedAt: meta?.refreshedAt ?? null })
  }, [])

  const refresh = useCallback(async () => {
    if (!collectionCenterId || controller.current || limited) return
    const current = new AbortController()
    controller.current = current
    setRefreshing(true)
    setError(null)
    try {
      await refreshFarmerCache(collectionCenterId, current.signal)
      await reload(collectionCenterId)
    } catch (caught) {
      if (!current.signal.aborted) setError(describeApiError(caught))
    } finally {
      if (controller.current === current) controller.current = null
      if (!current.signal.aborted) setRefreshing(false)
    }
  }, [collectionCenterId, reload, limited])

  useEffect(() => {
    if (!collectionCenterId) return
    let cancelled = false
    void (async () => {
      try {
        await reload(collectionCenterId)
      } catch {
        if (!cancelled) setCache({ loaded: true, farmers: [], refreshedAt: null })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [collectionCenterId, reload])

  useEffect(() => () => controller.current?.abort(), [])

  // Background refresh when the cache is missing or stale, and again after coming back online.
  const { loaded, refreshedAt } = cache
  useEffect(() => {
    if (limited) return
    if (!online) {
      wasOffline.current = true
      return
    }
    if (!loaded) return
    const stale = refreshedAt === null || Date.now() - refreshedAt > FARMER_CACHE_MAX_AGE_MS
    if (stale || wasOffline.current) {
      wasOffline.current = false
      void refresh()
    }
  }, [online, loaded, refreshedAt, refresh, limited])

  let status: FarmerLookupStatus
  if (!cache.loaded) status = 'loading'
  else if (refreshing) status = 'refreshing'
  else if (error) status = 'error'
  else if (cache.refreshedAt === null && !online) status = 'empty-offline'
  else status = 'ready'

  return {
    farmers: cache.farmers,
    status,
    lastRefreshedAt: cache.refreshedAt,
    refresh,
    error,
  }
}
