import { request } from './http'
import type { IntakeRecord, IntakeRequest } from './types'

// Assumed contract (Epic 5 is not built yet), see docs/api-assumptions.md.
// No Idempotency-Key and no timestamp are sent: Stage 3 decides both.
export async function createIntake(body: IntakeRequest): Promise<IntakeRecord> {
  const { data } = await request<IntakeRecord>('/api/v1/intakes', { method: 'POST', body })
  return data
}
