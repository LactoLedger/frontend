import { SYNC_TAG } from './queueConfig'

interface SyncCapableRegistration extends ServiceWorkerRegistration {
  sync?: { register(tag: string): Promise<void> }
}

// Asks the browser for a Background Sync. Never throws; a no-op where unsupported (e.g. iOS Safari),
// where the online event, app start, visibility change and the Retry sync button carry the load.
export async function requestBackgroundSync(): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    if (typeof window === 'undefined' || !('SyncManager' in window)) return
    const registration = (await navigator.serviceWorker.ready) as SyncCapableRegistration
    await registration.sync?.register(SYNC_TAG)
  } catch {
    // unsupported or blocked
  }
}
