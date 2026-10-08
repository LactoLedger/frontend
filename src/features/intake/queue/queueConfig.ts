// Assumed constants, flagged TBD-26 (on-device retention). Change them here only.

/** A record stuck in `syncing` longer than this is treated as `pending` and re-sent with the SAME key. */
export const SYNCING_LEASE_MS = 2 * 60 * 1000

/** 5xx / 408 / 429 replies before a record becomes `failed`. Network errors never count. */
export const MAX_SERVER_ERROR_ATTEMPTS = 5

/** Synced records stay visible in the panel this long, then are pruned. */
export const SYNCED_RETENTION_MS = 24 * 60 * 60 * 1000

export const SYNC_TAG = 'sync-intakes'
export const QUEUE_CHANGED_MESSAGE = 'intake-queue-changed'

/** Per-send timeout. Must stay below SYNCING_LEASE_MS so a hung send never outlives its lease. */
export const SEND_TIMEOUT_MS = 30000;
