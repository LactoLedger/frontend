import { expect } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'

// Fake values only. These match scripts/stub-api.mjs, which is the only server the `sw` project talks to.
export const STUB = 'http://localhost:8081'
export const DEMO = { username: 'demo-admin', password: 'demo-password' }
export const FARMER = { fullNumber: '0771234007', lastDigits: '4007' }

export interface StubStats {
  received: number
  created: number
  replayed: number
  conflicts: number
  duplicatesCreated: number
}
export interface StubIntake {
  key: string
  farmerId: string
  recordedAt: string
  recordedAtHeader: string | null
  count: number
}

export async function stubReset(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${STUB}/__stub/reset`)
  expect(response.ok()).toBe(true)
}
export async function stubConfig(
  request: APIRequestContext,
  config: { dropFirstResponse?: boolean; sessionSeconds?: number },
): Promise<void> {
  const response = await request.post(`${STUB}/__stub/config`, { data: config })
  expect(response.ok()).toBe(true)
}
export async function stubStats(request: APIRequestContext): Promise<StubStats> {
  return (await request.get(`${STUB}/__stub/stats`)).json()
}
export async function stubIntakes(request: APIRequestContext): Promise<StubIntake[]> {
  return (await request.get(`${STUB}/__stub/intakes`)).json()
}

export async function signIn(page: Page): Promise<void> {
  await page.getByLabel('Username').fill(DEMO.username)
  await page.getByLabel('Password').fill(DEMO.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

export async function waitForFarmerList(page: Page): Promise<void> {
  await expect(page.getByText(/Farmer list updated/)).toBeVisible()
}

/** Logs in online and waits until the Farmer list for offline lookup is on the device. */
export async function login(page: Page): Promise<void> {
  await page.goto('/login')
  await signIn(page)
  await page.waitForURL('**/intake/new')
  await waitForFarmerList(page)
}

/** The page is controlled by the Service Worker and the precache is complete (install + activate done). */
export async function waitForServiceWorkerControl(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
}

export interface IntakeInput {
  lastDigits?: string
  fullNumber?: string
  volume?: string
  lr?: string
  fat?: string
}

/** Enters one Intake through the UI exactly as Staff would: Farmer digits, pick, volume, LR, fat, Save. */
export async function enterIntake(page: Page, input: IntakeInput = {}): Promise<void> {
  const { lastDigits = FARMER.lastDigits, fullNumber = FARMER.fullNumber, volume = '20', lr = '28', fat = '4.5' } = input
  await page.getByRole('combobox').click()
  await page.keyboard.type(lastDigits)
  await page.getByRole('option', { name: new RegExp(fullNumber) }).click()
  await page.keyboard.type(volume)
  await page.keyboard.press('Enter')
  await page.keyboard.type(lr)
  await page.keyboard.press('Enter')
  await page.keyboard.type(fat)
  await page.getByRole('button', { name: 'Record intake' }).click()
}

/** Enters an Intake, waits for the confirmation card and returns its heading text. */
export async function recordIntake(page: Page, input?: IntakeInput): Promise<string> {
  await enterIntake(page, input)
  const heading = page.getByRole('heading', { name: /Saved on this device|Intake saved/ })
  await expect(heading).toBeVisible()
  return (await heading.textContent()) ?? ''
}

export async function recordAnother(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Record another Intake' }).click()
  await expect(page.getByRole('combobox')).toBeVisible()
}

/** Number of records in an IndexedDB object store of the page's origin (0 when the store does not exist). */
export async function idbCount(page: Page, dbName: string, storeName: string): Promise<number> {
  return page.evaluate(
    ([name, store]) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open(name)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          if (!db.objectStoreNames.contains(store)) {
            db.close()
            resolve(0)
            return
          }
          const count = db.transaction(store).objectStore(store).count()
          count.onsuccess = () => {
            db.close()
            resolve(count.result)
          }
          count.onerror = () => reject(count.error)
        }
      }),
    [dbName, storeName] as const,
  )
}

export interface InputCounts {
  taps: number
  keys: number
  enters: number
}

/** Counts REAL input events in the page (pointerdown = tap/click, keydown = key press). Call before the first goto. */
export async function trackInputs(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __inputs: { taps: number; keys: number; enters: number } }
    w.__inputs = { taps: 0, keys: 0, enters: 0 }
    window.addEventListener('pointerdown', () => (w.__inputs.taps += 1), true)
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Enter') w.__inputs.enters += 1
        else w.__inputs.keys += 1
      },
      true,
    )
  })
}
export async function resetInputCounts(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(window as unknown as { __inputs: object }).__inputs = { taps: 0, keys: 0, enters: 0 }
  })
}
export async function readInputCounts(page: Page): Promise<InputCounts> {
  return page.evaluate(() => (window as unknown as { __inputs: { taps: number; keys: number; enters: number } }).__inputs)
}
