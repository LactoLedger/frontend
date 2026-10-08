// Logic for the Service Worker `sync` event. Kept out of sw.ts so it is unit-testable.
import { QUEUE_CHANGED_MESSAGE } from './queueConfig'
import type { FlushSummary } from './syncEngine'

export interface SwSyncDeps {
  flush(): Promise<FlushSummary>
  notifyClients(): Promise<void>
}

// Throwing makes the browser reschedule the sync. Auth problems resolve: retrying cannot help.
export async function handleIntakeSync(deps: SwSyncDeps): Promise<void> {
  let summary: FlushSummary
  try {
    summary = await deps.flush()
  } finally {
    await deps.notifyClients().catch(() => undefined)
  }
  if (summary.stoppedBecause === 'auth-required') return
  if (summary.stoppedBecause === 'network' || summary.pending > 0) {
    throw new Error('Intakes are still waiting to send')
  }
}

export interface WindowClientsLike {
  matchAll(options: {
    type: 'window'
    includeUncontrolled: boolean
  }): Promise<readonly { postMessage(message: unknown): void }[]>
}

export async function notifyWindowClients(clients: WindowClientsLike): Promise<void> {
  const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of windows) client.postMessage({ type: QUEUE_CHANGED_MESSAGE })
}
