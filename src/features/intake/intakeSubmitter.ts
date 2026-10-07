import { createIntake } from '../../api/intakesApi'
import type { IntakeRecord, IntakeRequest } from '../../api/types'
import { classifyIntakeError } from './classifyIntakeResult'
import type { IntakeClassification } from './classifyIntakeResult'

export type IntakeFailure = Exclude<IntakeClassification, { kind: 'created-unreadable' }>

export type IntakeSubmitOutcome =
  | { status: 'created'; record: IntakeRecord }
  | { status: 'created-unreadable' }
  | { status: 'failed'; failure: IntakeFailure }

// THE seam. Stage 3 replaces this body with queue-first behaviour and adds the idempotency
// key and Intake timestamp here, in this one place. It does not check navigator.onLine: the form decides.
export async function submitIntake(request: IntakeRequest): Promise<IntakeSubmitOutcome> {
  try {
    const record = await createIntake(request)
    if (typeof record !== 'object' || record === null) return { status: 'created-unreadable' }
    return { status: 'created', record }
  } catch (error) {
    const classification = classifyIntakeError(error)
    if (classification.kind === 'created-unreadable') return { status: 'created-unreadable' }
    return { status: 'failed', failure: classification }
  }
}
