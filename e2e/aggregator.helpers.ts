// Shared helpers for project `aggregator` (e2e/aggregator-walkthrough.spec.ts) and the aggregator views of ui-audit.
// MSW mock mode only: no Aggregator can be provisioned on the real backend yet (TBD-18). Fake demo identity only.
// The aggregator session is IN MEMORY: every page.goto or reload ends it AND re-seeds the mock data. Sign in once
// per test and move with the page controls (or the router push below).
import type { Page } from '@playwright/test'
import { expect } from './roles.helpers'
import type { Recorded } from './roles.helpers'

export { expect, test, HTTP_4XX, setOffline } from './roles.helpers'
export { pushRoute } from './portal.helpers'
export type { Recorded } from './roles.helpers'

export const AGGREGATOR = { username: 'demo-aggregator', password: 'demo-password' } as const
export const AGGREGATOR_TOKEN = 'mock-aggregator-token'
export const AGGREGATE_PATHS = ['/api/v1/aggregate/volume', '/api/v1/aggregate/quality', '/api/v1/aggregate/payouts'] as const
export const LOGIN_PATH = '/api/v1/auth/aggregator/login'

export async function aggregatorLogin(page: Page, origin = ''): Promise<void> {
  await page.goto(`${origin}/aggregator/login`)
  await page.getByLabel('Username').fill(AGGREGATOR.username)
  await page.getByLabel('Password').fill(AGGREGATOR.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/aggregator/dashboard')
  await expect(page.getByRole('heading', { name: 'Network overview' })).toBeVisible()
  await expect(page.getByRole('table')).toBeVisible()
}

/** Requests the page made to one path, in order. */
export const callsTo = (apiRequests: Recorded[], method: string, path: string) =>
  apiRequests.filter((request) => request.method === method && new URL(request.url).pathname === path)

/** The aggregate GETs only, in order. */
export const aggregateCalls = (apiRequests: Recorded[]) =>
  apiRequests.filter((request) => (AGGREGATE_PATHS as readonly string[]).includes(new URL(request.url).pathname))

/** Everything the page could have kept: web storage, cookies and every IndexedDB record, as one string. */
export async function everythingStored(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const parts: string[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), document.cookie]
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(info.name as string)
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      for (const store of Array.from(db.objectStoreNames)) {
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        parts.push(JSON.stringify(rows))
      }
      db.close()
    }
    return parts.join('\n')
  })
}

/**
 * Makes the next `times` page fetches whose URL contains `match` answer with an HTTP error, without any network
 * traffic. page.route cannot be used: the MSW Service Worker answers these requests before Playwright sees them.
 */
export async function failFetch(page: Page, match: string, status: number, times = 1): Promise<void> {
  await page.evaluate(
    ({ needle, code, count }) => {
      let left = count
      const original = window.fetch
      window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        if (left > 0 && url.includes(needle)) {
          left -= 1
          const body = JSON.stringify({ success: false, data: null, error: 'Injected failure', meta: null })
          return Promise.resolve(new Response(body, { status: code, headers: { 'Content-Type': 'application/json' } }))
        }
        return original(input, init)
      }
    },
    { needle: match, code: status, count: times },
  )
}
