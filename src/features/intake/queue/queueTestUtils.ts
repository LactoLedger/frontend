// Test helpers only.
import type { QueuedIntake } from './queueTypes'
import type { SyncSession } from './syncEngine'

let counter = 0

export function makeRecord(overrides: Partial<QueuedIntake> = {}): QueuedIntake {
  counter += 1
  const base = Date.UTC(2026, 0, 1, 8, 0, 0) + counter * 1000
  return {
    idempotencyKey: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    collectionCenterId: 'mock-center-1',
    farmerId: `00000000-0000-4000-8000-${String(900 + counter).padStart(12, '0')}`,
    farmerLabel: '4007',
    volumeLiters: '20',
    lr: '28',
    fatPercent: '4.5',
    recordedAt: new Date(base).toISOString(),
    status: 'pending',
    attempts: 0,
    syncingSince: null,
    lastError: null,
    createdAt: base,
    syncedAt: null,
    result: null,
    ...overrides,
  }
}

export function makeSession(overrides: Partial<SyncSession> = {}): SyncSession {
  return {
    token: 'mock-token',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    collectionCenterId: 'mock-center-1',
    ...overrides,
  }
}
