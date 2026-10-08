// Temporary, in memory only (never persisted: half-typed entries are not queue data).
// Keeps typed values across a session expiry / 401 redirect to /login and back.
import type { IntakeFormValues } from './intakeValidation'

let draft: IntakeFormValues | null = null
let discarding = false

export function peekDraft(): IntakeFormValues | null {
  return draft
}

export function saveDraft(values: IntakeFormValues): void {
  if (discarding) return
  draft = { ...values }
}

export function clearDraft(): void {
  draft = null
}

// Explicit logout: typed values must not come back for the next person. Drafts stay blocked
// until the next form mount calls armDrafts().
export function discardDraftsUntilNextMount(): void {
  draft = null
  discarding = true
}

export function armDrafts(): void {
  discarding = false
}
