/// <reference types="node" />
import 'fake-indexeddb/auto'
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer'
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { clearAggregatorSession } from '../auth/aggregatorSession'
import { clearPortalSession } from '../auth/portalSession'
import { tokenStore } from '../auth/tokenStore'
import { armDrafts, clearDraft } from '../features/intake/intakeDraft'
import { resetRunnerForTests } from '../features/intake/queue/queueRunner'
import { resetMockDb } from '../mocks/mockDb'
import { server } from '../mocks/server'

// Multipart workaround (Stage 5). Under Vitest's jsdom environment File, Blob and FormData are
// jsdom's classes, but fetch() and MSW's request.formData() are Node's (undici): a jsdom File put
// into a FormData arrives empty (or as the text "[object File]") and undici's multipart parser
// asserts on jsdom's File. So the three globals are replaced by Node's own classes. Plain
// assignment is silently ignored here; defineProperty works. jsdom-only APIs on blobs
// (FileReader, URL.createObjectURL) are stubbed by the tests that need them.
const NodeFormData = Object.getPrototypeOf(
  await new Response(new URLSearchParams('a=b')).formData(),
).constructor as typeof FormData
for (const [name, value] of [
  ['File', NodeFile],
  ['Blob', NodeBlob],
  ['FormData', NodeFormData],
] as const) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}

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
  clearPortalSession()
  clearAggregatorSession()
  server.resetHandlers()
  resetMockDb()
  clearDraft()
  armDrafts()
  resetRunnerForTests()
  // Fresh database per test; the token store reopens lazily.
  globalThis.indexedDB = new IDBFactory()
})

afterAll(() => server.close())
