import type { PageMeta } from '../../../api/types'
import type { QueuedIntake } from './queueTypes'

// Client-side only: the data is the IndexedDB queue, so there is no API call (REQ-NF-USAB-4.1).
export const SAVED_INTAKE_PAGE_SIZES = [5, 10, 20] as const
export const SAVED_INTAKE_DEFAULT_PAGE_SIZE = SAVED_INTAKE_PAGE_SIZES[0]

// 0 = needs attention, 1 = other unsent (pending, syncing, held for another Collection Center), 2 = sent.
function group(record: QueuedIntake): number {
  if (record.status === 'failed') return 0
  return record.status === 'synced' ? 2 : 1
}

// Order BEFORE paging, so a record that needs attention is never hidden on a later page.
// Newest first inside each group (createdAt, then the queue's own order as a tie-break).
export function orderSavedIntakes(records: readonly QueuedIntake[]): QueuedIntake[] {
  return records
    .map((record, index) => ({ record, index }))
    .sort((a, b) => group(a.record) - group(b.record) || b.record.createdAt - a.record.createdAt || b.index - a.index)
    .map((entry) => entry.record)
}

export function clampPage(page: number, total: number, limit: number): number {
  const totalPages = Math.max(1, Math.ceil(total / limit))
  return Math.min(Math.max(1, Math.floor(page) || 1), totalPages)
}

export function paginate<T>(items: readonly T[], page: number, limit: number): { items: T[]; meta: PageMeta } {
  const total = items.length
  const current = clampPage(page, total, limit)
  const start = (current - 1) * limit
  return {
    items: items.slice(start, start + limit),
    meta: { total, page: current, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
  }
}

export function pageSavedIntakes(records: readonly QueuedIntake[], page: number, limit: number) {
  return paginate(orderSavedIntakes(records), page, limit)
}
