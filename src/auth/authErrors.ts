// Raised when the browser refuses to persist the session (storage blocked or full).
export interface StorageError {
  readonly isStorageError: true
  message: string
}

export function createStorageError(): StorageError {
  return {
    isStorageError: true,
    message: 'This browser is blocking offline storage, so sign-in cannot be remembered.',
  }
}

export function isStorageError(value: unknown): value is StorageError {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { isStorageError?: unknown }).isStorageError === true
  )
}
