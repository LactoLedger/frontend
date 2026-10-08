// No React, no window, no DOM: this runs in the page AND in the Service Worker.
// Dependencies are injected so the same code is unit-testable and shared.
import { isApiError } from '../../../api/errors'
import type { IntakeRecord } from '../../../api/types'
import { MAX_SERVER_ERROR_ATTEMPTS, SYNCING_LEASE_MS } from './queueConfig'
import type { QueueStore } from './queueStore'
import type { QueueError, QueueResult, QueuedIntake } from './queueTypes'

export interface SyncSession {
  token: string
  expiresAt: string
  collectionCenterId: string
}

export interface SyncDeps {
  queue: QueueStore
  /** Reads the auth DB fresh on every flush. */
  loadSession(): Promise<SyncSession | null>
  /** Resolves on 2xx with the created record; throws an ApiError otherwise. */
  send(record: QueuedIntake, session: SyncSession): Promise<{ record: IntakeRecord | null }>
  now(): number
}

export type StoppedBecause = 'done' | 'network' | 'auth-required'

export interface FlushSummary {
  synced: number
  failed: number
  pending: number
  held: number
  stoppedBecause: StoppedBecause
}

export interface FlushOneResult {
  state: QueuedIntake | null
  /** The created record when the server answered readably. */
  record: IntakeRecord | null
  stoppedBecause: StoppedBecause
  held: boolean
}

const SERVER_BUSY_MESSAGE = 'The server could not accept this Intake. Try again later.'

function failureMessage(status: number): string {
  switch (status) {
    case 404:
      return 'Farmer not found or consent not recorded.'
    case 400:
      return 'The measurements were not accepted.'
    case 403:
      return 'This Intake belongs to a different Collection Center.'
    default:
      return 'The server did not accept this Intake.'
  }
}

function toResult(record: IntakeRecord | null): QueueResult | null {
  if (!record || typeof record !== 'object') return null
  if (record.nf === undefined || record.snf === undefined || record.payoutAmount === undefined) {
    return null
  }
  return { nf: record.nf, snf: record.snf, payoutAmount: record.payoutAmount }
}

async function usableSession(deps: SyncDeps): Promise<SyncSession | null> {
  let session: SyncSession | null
  try {
    session = await deps.loadSession()
  } catch {
    return null
  }
  if (!session || !session.token || !session.collectionCenterId) return null
  if (!(Date.parse(session.expiresAt) > deps.now())) return null
  return session
}

const isDue = (record: QueuedIntake, now: number) =>
  record.status === 'pending' ||
  (record.status === 'syncing' &&
    (record.syncingSince === null || now - record.syncingSince >= SYNCING_LEASE_MS))

type AttemptOutcome =
  | { kind: 'synced'; record: IntakeRecord | null }
  | { kind: 'failed' }
  | { kind: 'continue' }
  | { kind: 'stop-network' }
  | { kind: 'stop-auth' }

// One send attempt for a claimed record. Never drops a record; unknown errors count as network.
async function attempt(
  deps: SyncDeps,
  session: SyncSession,
  record: QueuedIntake,
): Promise<AttemptOutcome> {
  const key = record.idempotencyKey
  try {
    const { record: created } = await deps.send(record, session)
    await deps.queue.markSynced(key, toResult(created))
    return { kind: 'synced', record: created }
  } catch (error) {
    if (!isApiError(error) || error.status === undefined) {
      await deps.queue.markPending(key, {
        error: { code: 'network', message: 'No connection. It will be sent automatically.' },
        countAttempt: false,
      })
      return { kind: 'stop-network' }
    }
    const { status } = error
    if (status >= 200 && status < 300) {
      // The Intake WAS created; the body could not be read. Never retry, never a failure.
      await deps.queue.markSynced(key, null)
      return { kind: 'synced', record: null }
    }
    if (status === 401) {
      await deps.queue.markPending(key, {
        error: { code: 401, message: 'Sign in again to send this Intake.' },
        countAttempt: false,
      })
      return { kind: 'stop-auth' }
    }
    if (status === 408 || status === 429 || status >= 500) {
      const lastError: QueueError = { code: status, message: SERVER_BUSY_MESSAGE }
      const updated = await deps.queue.markPending(key, { error: lastError, countAttempt: true })
      if (updated && updated.attempts >= MAX_SERVER_ERROR_ATTEMPTS) {
        await deps.queue.markFailed(key, lastError)
        return { kind: 'failed' }
      }
      return { kind: 'continue' }
    }
    if (status >= 400) {
      await deps.queue.markFailed(key, { code: status, message: failureMessage(status) })
      return { kind: 'failed' }
    }
    // 1xx / 3xx: unexpected, treat as a connection problem
    await deps.queue.markPending(key, {
      error: { code: 'network', message: 'No connection. It will be sent automatically.' },
      countAttempt: false,
    })
    return { kind: 'stop-network' }
  }
}

async function countPending(deps: SyncDeps, centerId: string): Promise<number> {
  const all = await deps.queue.list()
  return all.filter((r) => r.collectionCenterId === centerId && (r.status === 'pending' || r.status === 'syncing')).length
}

export async function flushQueue(deps: SyncDeps): Promise<FlushSummary> {
  const session = await usableSession(deps)
  if (!session) {
    return { synced: 0, failed: 0, pending: 0, held: 0, stoppedBecause: 'auth-required' }
  }

  const due = (await deps.queue.list()).filter((r) => isDue(r, deps.now()))
  const mine = due.filter((r) => r.collectionCenterId === session.collectionCenterId)
  const held = due.length - mine.length // never sent, never failed, never dropped

  let synced = 0
  let failed = 0
  let stoppedBecause: StoppedBecause = 'done'

  for (const candidate of mine) {
    const claimed = await deps.queue.claim(candidate.idempotencyKey, deps.now())
    if (!claimed) continue // someone else is sending it
    const outcome = await attempt(deps, session, claimed)
    if (outcome.kind === 'synced') synced += 1
    else if (outcome.kind === 'failed') failed += 1
    else if (outcome.kind === 'stop-network') {
      stoppedBecause = 'network'
      break
    } else if (outcome.kind === 'stop-auth') {
      stoppedBecause = 'auth-required'
      break
    }
  }

  return {
    synced,
    failed,
    pending: await countPending(deps, session.collectionCenterId),
    held,
    stoppedBecause,
  }
}

export async function flushOne(deps: SyncDeps, key: string): Promise<FlushOneResult> {
  const current = await deps.queue.get(key)
  const session = await usableSession(deps)
  if (!session) {
    return { state: current, record: null, stoppedBecause: 'auth-required', held: false }
  }
  if (current && current.collectionCenterId !== session.collectionCenterId) {
    return { state: current, record: null, stoppedBecause: 'done', held: true }
  }
  const claimed = await deps.queue.claim(key, deps.now())
  if (!claimed) {
    // Someone else is (or was) sending it: report what the queue says now, not the old snapshot.
    return { state: await deps.queue.get(key), record: null, stoppedBecause: 'done', held: false }
  }
  const outcome = await attempt(deps, session, claimed)
  const state = await deps.queue.get(key)
  return {
    state,
    record: outcome.kind === 'synced' ? outcome.record : null,
    stoppedBecause:
      outcome.kind === 'stop-network' ? 'network' : outcome.kind === 'stop-auth' ? 'auth-required' : 'done',
    held: false,
  }
}
