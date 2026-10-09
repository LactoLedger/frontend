import type { CollectionCenter, IntakeRecord } from '../../api/types'
import { requestBackgroundSync } from './queue/backgroundSync'
import { queue, requestPersistentStorage } from './queue/queueStore'
import { realSyncDeps } from './queue/realSyncDeps'
import type { QueuedIntake } from './queue/queueTypes'
import { flushOne } from './queue/syncEngine'
import type { SyncDeps } from './queue/syncEngine'
import { generateIdempotencyKey } from './queue/uuid'
import type { IntakeFormValues } from './intakeValidation'

export type SaveIntakeOutcome =
  | { status: 'created'; record: IntakeRecord }
  | { status: 'created-unreadable' }
  | { status: 'queued'; reason: 'offline' | 'retry' | 'auth' }
  | { status: 'rejected'; httpStatus: number; field: 'farmer' | null }
  | { status: 'not-saved' }

// THE seam between the form and the queue. Write-ahead: the Intake is stored on this device
// BEFORE any network call, so a saved Intake is never lost. Call only with validated values.
export async function saveIntake(
  values: IntakeFormValues,
  center: CollectionCenter,
  deps: SyncDeps = realSyncDeps,
  onEnqueued?: () => void,
): Promise<SaveIntakeOutcome> {
  if (!values.farmer) return { status: 'not-saved' }
  const now = Date.now()
  const record: QueuedIntake = {
    idempotencyKey: generateIdempotencyKey(), // before any network call, never changes
    collectionCenterId: center.collectionCenterId,
    farmerId: values.farmer.farmerId,
    farmerLabel: values.farmer.mobileNumber.slice(-4),
    volumeLiters: values.volume.trim(),
    lr: values.lr.trim(),
    fatPercent: values.fat.trim(),
    recordedAt: new Date(now).toISOString(),
    status: 'pending',
    attempts: 0,
    syncingSince: null,
    lastError: null,
    createdAt: now,
    syncedAt: null,
    result: null,
  }

  try {
    await deps.queue.enqueue(record)
  } catch {
    return { status: 'not-saved' } // never pretend it was saved
  }
  onEnqueued?.() // the Intake is now safe on this device
  if (deps.queue === queue) requestPersistentStorage()

  if (!navigator.onLine) {
    void requestBackgroundSync() // offline: register right after the write-ahead
    return { status: 'queued', reason: 'offline' }
  }

  const result = await flushOne(deps, record.idempotencyKey)
  const state = result.state
  if (state?.status === 'synced') {
    return result.record
      ? { status: 'created', record: result.record }
      : { status: 'created-unreadable' }
  }
  if (state?.status === 'failed') {
    // The Staff member is looking at the form: hand the rejection back and drop the record.
    const code = state.lastError?.code
    const httpStatus = typeof code === 'number' ? code : 400
    await deps.queue.discard(record.idempotencyKey).catch(() => undefined)
    return { status: 'rejected', httpStatus, field: httpStatus === 404 ? 'farmer' : null }
  }
  if (result.stoppedBecause === 'auth-required') {
    return { status: 'queued', reason: 'auth' } // expired session: it is sent after signing in again
  }
  // Online: only after the immediate attempt left it pending, so the Service Worker cannot
  // race the page for the same record.
  void requestBackgroundSync()
  return { status: 'queued', reason: 'retry' }
}
