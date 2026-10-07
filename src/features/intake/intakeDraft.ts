// Temporary, in memory only (not persisted): keeps typed values across the 401 redirect to /login
// and back. Replaced by the Stage 3 queue.
import type { IntakeFormValues } from './intakeValidation'

let draft: IntakeFormValues | null = null

export function saveDraft(values: IntakeFormValues): void {
  draft = { ...values }
}

export function takeDraft(): IntakeFormValues | null {
  const taken = draft
  draft = null
  return taken
}
