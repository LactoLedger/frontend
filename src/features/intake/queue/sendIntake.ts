// The real `send` for the sync engine. Used in the page and in the Service Worker.
// Contract is PROPOSED (ADR-0007, backend not implemented), see docs/api-assumptions.md.
import { request } from '../../../api/http'
import type { IntakeRecord } from '../../../api/types'
import { toIntakeRequestFromStrings } from '../intakeValidation'
import { SEND_TIMEOUT_MS } from './queueConfig'
import type { SyncSession } from './syncEngine'
import type { QueuedIntake } from './queueTypes'

export async function sendIntake(
  record: QueuedIntake,
  session: SyncSession,
): Promise<{ record: IntakeRecord | null }> {
  const { data } = await request<IntakeRecord>('/api/v1/intakes', {
    method: 'POST',
    body: toIntakeRequestFromStrings({
      farmerId: record.farmerId,
      collectionCenterId: record.collectionCenterId,
      volume: record.volumeLiters,
      lr: record.lr,
      fat: record.fatPercent,
    }),
    headers: {
      'Idempotency-Key': record.idempotencyKey, // same key on every attempt
      'X-Recorded-At': record.recordedAt,
    },
    token: session.token,
    timeoutMs: SEND_TIMEOUT_MS,
  })
  return { record: typeof data === 'object' && data !== null ? data : null }
}
