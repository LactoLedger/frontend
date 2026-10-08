export type QueueStatus = 'pending' | 'syncing' | 'synced' | 'failed'

// Generic text only: never the server's wording, bodies, ids or mobile numbers.
export interface QueueError {
  code: number | 'network'
  message: string
}

export interface QueueResult {
  nf: number | string
  snf: number | string
  payoutAmount: number | string
}

// Data minimisation (PDPA): the Farmer is shown by the last 4 digits only. Decimals are the
// VALIDATED STRINGS, never numbers; they become numbers in exactly one function.
export interface QueuedIntake {
  idempotencyKey: string // generated at Save, never changes
  collectionCenterId: string
  farmerId: string
  farmerLabel: string
  volumeLiters: string
  lr: string
  fatPercent: string
  recordedAt: string // ISO 8601 UTC, captured at Save
  status: QueueStatus
  attempts: number
  syncingSince: number | null // epoch ms
  lastError: QueueError | null
  createdAt: number // epoch ms
  syncedAt: number | null // epoch ms
  result: QueueResult | null
}
