// Page-side flush coordinator: one flush at a time per context (claim makes overlap safe anyway),
// with a tiny external store so React can show "flushing" and "sign in to send".
import { requestBackgroundSync } from './backgroundSync'
import { realSyncDeps } from './realSyncDeps'
import { queue } from './queueStore'
import { flushQueue } from './syncEngine'
import type { FlushSummary } from './syncEngine'

export interface RunnerState {
  flushing: boolean
  authRequired: boolean
}

let state: RunnerState = { flushing: false, authRequired: false }
const listeners = new Set<() => void>()
let inFlight: Promise<FlushSummary> | null = null

function setState(next: RunnerState) {
  state = next
  for (const listener of [...listeners]) listener()
}

export const getRunnerState = () => state

export function subscribeRunner(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// A call made while a pass is running asks for one more pass afterwards (new records or a
// "Try again" may have arrived after that pass listed its work).
let rerun = false

async function pass(): Promise<FlushSummary> {
  const summary = await flushQueue(realSyncDeps)
  await queue.pruneSynced(Date.now()).catch(() => 0)
  setState({
    flushing: true,
    authRequired: summary.stoppedBecause === 'auth-required' && (await hasWaiting()),
  })
  if (summary.pending > 0) void requestBackgroundSync()
  return summary
}

export function flushNow(): Promise<FlushSummary> {
  if (inFlight) {
    rerun = true
    return inFlight
  }
  setState({ ...state, flushing: true })
  inFlight = (async () => {
    try {
      let summary: FlushSummary
      do {
        rerun = false
        summary = await pass()
      } while (rerun && summary.stoppedBecause === 'done')
      return summary
    } finally {
      inFlight = null
      rerun = false
      setState({ ...state, flushing: false })
    }
  })()
  return inFlight
}

async function hasWaiting(): Promise<boolean> {
  const counts = await queue.counts()
  return counts.pending + counts.syncing > 0
}

export function resetRunnerForTests(): void {
  inFlight = null
  rerun = false
  state = { flushing: false, authRequired: false }
}
