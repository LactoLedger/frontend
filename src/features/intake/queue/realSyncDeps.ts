// Real dependencies for the sync engine. No DOM or React here: shared by the page and the Service Worker.
import { tokenStore } from '../../../auth/tokenStore'
import { queue } from './queueStore'
import { sendIntake } from './sendIntake'
import type { SyncDeps, SyncSession } from './syncEngine'

// Reads the auth DB fresh on every flush: a Service Worker has no in-memory session.
export async function loadSessionFromAuthDb(): Promise<SyncSession | null> {
  const { session, center } = await tokenStore.load()
  if (!session || !center) return null
  return {
    token: session.token,
    expiresAt: session.expiresAt,
    collectionCenterId: center.collectionCenterId,
  }
}

export const realSyncDeps: SyncDeps = {
  queue,
  loadSession: loadSessionFromAuthDb,
  send: sendIntake,
  now: Date.now,
}
