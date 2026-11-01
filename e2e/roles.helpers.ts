// Shared helpers for project `roles` (e2e/role-walkthrough.spec.ts). MSW mock mode only: there is no backend yet.
// Fake demo accounts only. The mock data (src/mocks/mockDb.ts) lives in the page's memory and is re-seeded on every
// full page load (page.goto / reload), and every Playwright test gets a fresh browser context. Inside a test, move
// with the navigation links (not page.goto) once you are signed in, or the mock data resets under you.
import { expect, test as base } from '@playwright/test'
import type { Page, Request } from '@playwright/test'

export type Role = 'admin' | 'staff'
export const ACCOUNTS: Record<Role, { username: string; password: string; label: string }> = {
  admin: { username: 'demo-admin', password: 'demo-password', label: 'Collection Center Admin' },
  staff: { username: 'demo-staff', password: 'demo-password', label: 'Collection Center Staff' },
}
export const ROLES: Role[] = ['admin', 'staff']

// Mock Farmers (src/mocks/mockDb.ts seedFarmers). Index i: mobile 077123(4000+7i) for i<15, 071234(5000+13i) after.
export const FARMER_WITH_CONSENT = { full: '0771234007', last: '4007' } // i=1, smartphone
export const FARMER_NO_CONSENT = { full: '0771234021', last: '4021' } // i=3, consent not recorded

// Secrets and personal data that must never reach the console.
export const SENSITIVE = [
  'mock-token',
  'mock-token-staff',
  'Bearer ',
  '0771234',
  '0712345',
  'IDEM',
  // Farmer Portal demo values (project `portal`): tokens and the demo mobile numbers.
  'mock-farmer-token',
  '0771000001',
  '0771000002',
  '0771000003',
]

/** MSW's own console logging: `[MSW]` group headers and the `Request {…}` / `Response {…}` objects under them. */
export const MSW_LOG = /\[MSW\]|^log: (Request|Response) \{/

/** Chromium logs every non-2xx response as a console error. A test that PROVOKES a refusal says so by allowing it. */
export const HTTP_4XX = /^error: Failed to load resource: the server responded with a status of 4\d\d/

export interface Recorded {
  method: string
  url: string
  body: string | null
  idempotencyKey: string | null
  /** The Authorization request header, when the browser exposes it to the test. */
  authorization: string | null
}

export interface RolesFixtures {
  /** console errors/warnings and uncaught page errors seen in this test */
  consoleProblems: string[]
  /** every console message of every type */
  consoleAll: string[]
  /** console texts a test may legitimately produce (each use must be explained in the test) */
  allowConsole: RegExp[]
  /** API requests (/api/) made by the page */
  apiRequests: Recorded[]
}

export const test = base.extend<RolesFixtures>({
  allowConsole: async ({ page }, provide) => {
    void page // Playwright needs a destructured first argument; this one is a fresh list per test
    await provide([])
  },
  consoleAll: [
    async ({ page }, provide) => {
      const all: string[] = []
      page.on('console', (message) => all.push(`${message.type()}: ${message.text()}`))
      page.on('pageerror', (error) => all.push(`pageerror: ${error.message}`))
      await provide(all)
    },
    { auto: true },
  ],
  consoleProblems: [async ({ page, allowConsole, consoleAll }, provide) => {
    const problems: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`)
    })
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
    await provide(problems)
    // Every test doubles as the H check: no console error or warning, and nothing sensitive printed.
    const unexpected = problems.filter((text) => !allowConsole.some((pattern) => pattern.test(text)))
    expect(unexpected, 'console errors or warnings').toEqual([])
    // MSW's own request logger (mock mode only, not in production builds) prints whole mocked responses, token
    // included. That is reported as bug RW-BUG-01 in the report, so it is excluded here to keep the check useful
    // for output that comes from the application's own code.
    const leaked = consoleAll
      .filter((text) => !MSW_LOG.test(text))
      .filter((text) => SENSITIVE.some((secret) => text.includes(secret)))
    expect(leaked, 'sensitive values in the console').toEqual([])
  }, { auto: true }],
  apiRequests: async ({ page }, provide) => {
    const seen: Recorded[] = []
    page.on('request', (request: Request) => {
      if (request.url().includes('/api/')) {
        seen.push({
          method: request.method(),
          url: request.url(),
          body: request.postData(),
          idempotencyKey: request.headers()['idempotency-key'] ?? null,
          authorization: request.headers()['authorization'] ?? null,
        })
      }
    })
    await provide(seen)
  },
})
export { expect }

export async function loginAs(page: Page, role: Role, origin = ''): Promise<void> {
  await page.goto(`${origin}/login`)
  await page.getByLabel('Username').fill(ACCOUNTS[role].username)
  await page.getByLabel('Password').fill(ACCOUNTS[role].password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/intake/new')
  await expect(page.getByRole('heading', { name: 'Record milk intake' })).toBeVisible()
  await expect(page.getByText(/Farmer list updated/)).toBeVisible()
}

export const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' })

export async function goTo(page: Page, link: 'Milk Intake' | 'Farmers' | 'Collection Centers' | 'Disbursements' | 'Inquiries'): Promise<void> {
  await mainNav(page).getByRole('link', { name: link }).click()
}

/** Smallest valid files for the upload checks; bytes decide the type, never the name. */
export const FILES = {
  pdf: { name: 'proof.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%fake\n') },
  png: {
    name: 'proof.png',
    mimeType: 'image/png',
    buffer: Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex'),
  },
  notAProof: { name: 'proof.pdf', mimeType: 'application/pdf', buffer: Buffer.from('this is plain text, not a pdf') },
  textFile: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
  empty: { name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) },
  tooLarge: { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(10 * 1024 * 1024 + 10)]) },
}

/** Picks a file in the n-th file input (0 = camera input, 1 = "Choose a file") inside a region. */
export async function chooseFile(page: Page, regionName: string | RegExp, file: (typeof FILES)[keyof typeof FILES]): Promise<void> {
  await page.getByRole('region', { name: regionName }).locator('input[type="file"]').nth(1).setInputFiles(file)
}

export async function setOffline(page: Page, offline: boolean): Promise<void> {
  await page.context().setOffline(offline)
  await expect(page.getByRole('status').filter({ hasText: /^(Online|Offline)$/ })).toHaveText(offline ? 'Offline' : 'Online')
}
