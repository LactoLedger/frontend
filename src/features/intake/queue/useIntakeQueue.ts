import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useAuth } from '../../../auth/useAuth'
import { QUEUE_CHANGED_MESSAGE } from './queueConfig'
import { queue } from './queueStore'
import type { QueuedIntake } from './queueTypes'
import { flushNow, getRunnerState, subscribeRunner } from './queueRunner'

export function useIntakeQueue() {
  const { center } = useAuth()
  const [records, setRecords] = useState<QueuedIntake[]>([])
  const runner = useSyncExternalStore(subscribeRunner, getRunnerState)

  const reload = useCallback(async () => {
    try {
      setRecords(await queue.list())
    } catch {
      // unreadable queue: keep showing the last known list
    }
  }, [])

  useEffect(() => {
    queueMicrotask(() => void reload())
    const unsubscribe = queue.subscribe(() => void reload())
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === QUEUE_CHANGED_MESSAGE) void reload()
    }
    const container = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker
    container?.addEventListener('message', onMessage)
    return () => {
      unsubscribe()
      container?.removeEventListener('message', onMessage)
    }
  }, [reload])

  const centerId = center?.collectionCenterId ?? null
  const mine = centerId ? records.filter((r) => r.collectionCenterId === centerId) : records
  const held = centerId
    ? records.filter((r) => r.collectionCenterId !== centerId && r.status !== 'synced')
    : []
  const waiting = mine.filter((r) => r.status === 'pending' || r.status === 'syncing').length
  const failed = mine.filter((r) => r.status === 'failed').length
  const unsent = records.filter((r) => r.status !== 'synced').length

  const syncNow = useCallback(async () => {
    try {
      await flushNow()
    } catch {
      // surfaced through the record states
    }
  }, [])

  const retry = useCallback(
    async (key: string) => {
      await queue.retry(key)
      await syncNow()
    },
    [syncNow],
  )

  const discard = useCallback((key: string) => queue.discard(key), [])

  return {
    records,
    held,
    waiting,
    failed,
    unsent,
    flushing: runner.flushing,
    authRequired: runner.authRequired,
    syncNow,
    retry,
    discard,
  }
}
