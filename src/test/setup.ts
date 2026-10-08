import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { tokenStore } from '../auth/tokenStore'
import { armDrafts, clearDraft } from '../features/intake/intakeDraft'
import { resetRunnerForTests } from '../features/intake/queue/queueRunner'
import { resetMockDb } from '../mocks/mockDb'
import { server } from '../mocks/server'

// The PWA register hook is a virtual module; tests never register a Service Worker.
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, () => undefined],
    offlineReady: [false, () => undefined],
    updateServiceWorker: () => Promise.resolve(),
  }),
}))

// Parallel test files share one CPU: give async queries more room than the 1s default.
configure({ asyncUtilTimeout: 4000 })

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))

afterEach(async () => {
  cleanup()
  await tokenStore.clearAuth()
  server.resetHandlers()
  resetMockDb()
  clearDraft()
  armDrafts()
  resetRunnerForTests()
  // Fresh database per test; the token store reopens lazily.
  globalThis.indexedDB = new IDBFactory()
})

afterAll(() => server.close())
