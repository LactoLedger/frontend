/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { realSyncDeps } from './features/intake/queue/realSyncDeps'
import { SYNC_TAG } from './features/intake/queue/queueConfig'
import { flushQueue } from './features/intake/queue/syncEngine'
import { handleIntakeSync, notifyWindowClients } from './features/intake/queue/swSync'

// Minimal local type: SyncEvent is not in the standard WebWorker lib.
interface SyncEvent extends ExtendableEvent {
  readonly tag: string
  readonly lastChance: boolean
}

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: { url: string; revision: string | null }[]
}

// Keep this file tiny: all logic lives in features/intake/queue/swSync.ts (unit-tested).
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// App shell for navigations (so /intake/new opens offline). Never for the API.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }),
)
// Deliberately NO runtime caching of /api responses: stale or authorised data must never come from a cache.

// registerType "prompt": the page asks before a new version takes over.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting()
})
clientsClaim()

;(self as unknown as { addEventListener(type: 'sync', listener: (event: SyncEvent) => void): void }).addEventListener(
  'sync',
  (event) => {
    if (event.tag !== SYNC_TAG) return
    event.waitUntil(
      handleIntakeSync({
        flush: () => flushQueue(realSyncDeps),
        notifyClients: () => notifyWindowClients(self.clients),
      }),
    )
  },
)
