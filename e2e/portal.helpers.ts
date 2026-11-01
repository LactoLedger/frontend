// Shared helpers for project `portal` (e2e/portal-walkthrough.spec.ts) and the portal views of ui-audit.
// MSW mock mode only: no Farmer can log in on the real backend yet (TBD-20). Fake demo Farmers only.
// The portal session is IN MEMORY (decision D1): every page.goto or reload ends it AND re-seeds the mock
// data. Sign in once per test and move with the navigation links (or the router push below).
import type { Page } from '@playwright/test'
import { expect } from './roles.helpers'
import type { Recorded } from './roles.helpers'

export { expect, test, HTTP_4XX, setOffline, mainNav } from './roles.helpers'
export type { Recorded } from './roles.helpers'

export const PORTAL_ACCOUNTS = {
  farmer1: { mobile: '0771000001', password: 'demo-password', label: 'SMARTPHONE, with history' },
  farmer2: { mobile: '0771000002', password: 'demo-password', label: 'SMARTPHONE, no history' },
  farmer3: { mobile: '0771000003', password: 'demo-password', label: 'FEATURE_PHONE (never allowed)' },
} as const

export async function portalLogin(page: Page, mobile: string, origin = '', password = 'demo-password'): Promise<void> {
  await page.goto(`${origin}/portal/login`)
  await page.getByLabel('Mobile number').fill(mobile)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/portal/dashboard')
  await expect(page.getByRole('heading', { name: 'Your dashboard' })).toBeVisible()
}

export const portalNav = (page: Page) => page.getByRole('navigation', { name: 'Main' })

export async function goToPortal(page: Page, link: 'Dashboard' | 'Receipts' | 'Inquiries'): Promise<void> {
  await portalNav(page).getByRole('link', { name: link }).click()
}

/** Types a URL without a page load: the session and the mock data survive (client router only). */
export async function pushRoute(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    window.history.pushState({}, '', target)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
}

/** PORTAL.10 client side: no API request ever carries a Farmer id or a Collection Center id. */
export function expectNoOwnerIds(apiRequests: Recorded[]): void {
  for (const request of apiRequests) {
    expect(request.url, `URL of ${request.method}`).not.toMatch(/farmerId|collectionCenterId/i)
    expect(request.body ?? '', `body of ${request.method} ${request.url}`).not.toMatch(/farmerId|collectionCenterId/i)
  }
}

/** Requests the page made to a portal path, in order. */
export const callsTo = (apiRequests: Recorded[], method: string, path: string) =>
  apiRequests.filter((request) => request.method === method && new URL(request.url).pathname === path)
