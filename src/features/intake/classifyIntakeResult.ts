import { isApiError } from '../../api/errors'

export type IntakeClassification =
  | { kind: 'created-unreadable' }
  | { kind: 'rejected'; status: number; field: 'farmer' | null }
  | { kind: 'unauthorized' }
  | { kind: 'retryable' }

// Pure and total: every error maps to exactly one class. Logic uses status/kind, never message text.
export function classifyIntakeError(error: unknown): IntakeClassification {
  if (!isApiError(error)) return { kind: 'retryable' }
  const { status } = error
  if (status === undefined) return { kind: 'retryable' } // network
  // A 2xx means the Intake WAS created. Never treat it as failure or prompt a resubmit.
  if (status >= 200 && status < 300) return { kind: 'created-unreadable' }
  if (status === 401) return { kind: 'unauthorized' }
  if (status === 408 || status === 429 || status >= 500) return { kind: 'retryable' }
  if (status >= 400) return { kind: 'rejected', status, field: status === 404 ? 'farmer' : null }
  return { kind: 'retryable' }
}
