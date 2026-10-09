import { useEffect } from 'react'
import { useAuth } from '../../../auth/useAuth'
import { flushNow } from './queueRunner'

const run = () => void flushNow().catch(() => undefined)

// Mounted once in StaffShell. Flushes on mount, when the session (or its Collection Center)
// becomes available, on the `online` event and when the tab becomes visible again.
// Background Sync is only a bonus: iOS Safari has none, so these triggers carry the load.
export function useQueueAutoFlush() {
  const { status, center, limited } = useAuth()
  const active = status === 'authenticated' && !limited // expired session: nothing is sent
  const centerId = center?.collectionCenterId ?? null

  useEffect(() => {
    if (active) queueMicrotask(run)
  }, [active, centerId])

  useEffect(() => {
    if (!active) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') run()
    }
    window.addEventListener('online', run)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', run)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [active])
}
