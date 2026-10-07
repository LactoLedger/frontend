import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { server } from '../mocks/server'

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(async () => {
  cleanup()
  await tokenStore.clearAuth()
  server.resetHandlers()
  // Fresh database per test; the token store reopens lazily.
  globalThis.indexedDB = new IDBFactory()
})

afterAll(() => server.close())
