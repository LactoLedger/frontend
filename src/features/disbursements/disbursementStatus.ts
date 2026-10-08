// Status labels and the actions each status allows, as a pure table. UX only: the backend enforces
// the state machine (a wrong action gets 400/409).
import type { Disbursement } from '../../api/types'

export type DisbursementAction = 'upload-proof' | 'flag' | 'reversal'
export type StatusTone = 'success' | 'warning' | 'error' | 'neutral'

export const KNOWN_STATUSES = ['INITIATED', 'PROOF_UPLOADED', 'CONFIRMED', 'DISPUTED', 'FLAGGED'] as const

const LABELS: Record<string, string> = {
  INITIATED: 'Proof of Payment needed',
  PROOF_UPLOADED: 'Checking proof',
  CONFIRMED: 'Confirmed',
  DISPUTED: 'Disputed',
  FLAGGED: 'Flagged',
}
const TONES: Record<string, StatusTone> = {
  INITIATED: 'warning',
  PROOF_UPLOADED: 'neutral',
  CONFIRMED: 'success',
  DISPUTED: 'error',
  FLAGGED: 'error',
}

export function statusLabel(status: string): string {
  return LABELS[status] ?? 'Unknown status'
}

export function statusTone(status: string): StatusTone {
  return TONES[status] ?? 'neutral'
}

// DISPUTED and FLAGGED are one "under dispute" state in the UI (same actions).
export const isUnderDispute = (status: string) => status === 'DISPUTED' || status === 'FLAGGED'

export function allowedActions(
  record: Pick<Disbursement, 'status' | 'reversalOfDisbursementId'>,
): DisbursementAction[] {
  switch (record.status) {
    case 'INITIATED':
      return ['upload-proof']
    case 'CONFIRMED':
      // Assumption: a correcting (Reversal) record cannot itself be flagged.
      return record.reversalOfDisbursementId ? [] : ['flag']
    case 'DISPUTED':
    case 'FLAGGED':
      return ['reversal']
    default:
      return [] // PROOF_UPLOADED is transient; unknown statuses allow nothing
  }
}

export const ACTION_LABELS: Record<DisbursementAction, string> = {
  'upload-proof': 'Upload Proof of Payment',
  flag: 'Flag this Disbursement',
  reversal: 'Create Reversal',
}
