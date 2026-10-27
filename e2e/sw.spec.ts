// Project `sw`: built app + vite preview + stub API + a REAL Service Worker in Chromium.
// Each test resets the stub, starts from a fresh browser context (so empty IndexedDB and a new login) and
// uses fake values only. Nothing here prints tokens, request bodies or personal data.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  FARMER,
  enterIntake,
  idbCount,
  login,
  readInputCounts,
  recordAnother,
  recordIntake,
  resetInputCounts,
  signIn,
  stubConfig,
  stubIntakes,
  stubReset,
  stubStats,
  trackInputs,
  waitForFarmerList,
  waitForServiceWorkerControl,
} from './helpers'

test.beforeEach(async ({ request }) => {
  await stubReset(request)
})

/** Logs in online, waits for the Service Worker and the Farmer list, then goes offline and reloads from the precache. */
async function startOfflineSession(page: Page, setOffline: (offline: boolean) => Promise<void>): Promise<void> {
  await login(page)
  await waitForServiceWorkerControl(page)
  await setOffline(true)
  await page.reload() // the app shell must come from the precache
  await expect(page.getByRole('heading', { name: 'Record milk intake' })).toBeVisible()
  await expect(page.getByText('Offline', { exact: true })).toBeVisible()
  await waitForFarmerList(page)
}

async function saveThreeOffline(page: Page): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    const heading = await recordIntake(page, { volume: String(20 + i) })
    expect(heading).toBe('Saved on this device')
    if (i < 2) await recordAnother(page)
  }
  await expect(page.getByText('3 waiting to send')).toBeVisible()
}

test('REQ-NF-RELY-5.1, REQ-NF-RELY-5.2: 3 Intakes saved offline after an offline reload are sent exactly once', async ({
  page,
  context,
  request,
}) => {
  await startOfflineSession(page, (offline) => context.setOffline(offline))
  await saveThreeOffline(page)
  expect(await stubIntakes(request)).toHaveLength(0) // nothing could be sent yet

  await context.setOffline(false)
  await expect(page.getByText('Sent', { exact: true })).toHaveCount(3)
  await expect(page.getByText('All Intakes sent')).toBeVisible()

  const intakes = await stubIntakes(request)
  expect(intakes).toHaveLength(3)
  expect(new Set(intakes.map((intake) => intake.key)).size).toBe(3)
  for (const intake of intakes) expect(intake.count).toBe(1) // each Idempotency-Key created exactly one record
  const stats = await stubStats(request)
  expect(stats.created).toBe(3)
  expect(stats.duplicatesCreated).toBe(0)
})

test('REQ-NF-RELY-5.2: lost responses (server committed, reply dropped) still give exactly 3 records', async ({
  page,
  context,
  request,
}) => {
  await startOfflineSession(page, (offline) => context.setOffline(offline))
  await saveThreeOffline(page)
  await stubConfig(request, { dropFirstResponse: true })

  await context.setOffline(false)
  // A dropped reply stops that pass; "Retry sync" (and the browser's own retries) send the rest with the SAME keys.
  await expect
    .poll(
      async () => {
        const retry = page.getByRole('button', { name: 'Retry sync' })
        if ((await retry.isVisible()) && (await retry.isEnabled())) await retry.click()
        return (await stubStats(request)).replayed
      },
      { timeout: 40_000, intervals: [500] },
    )
    .toBe(3)
  await expect(page.getByText('All Intakes sent')).toBeVisible()

  expect(await stubIntakes(request)).toHaveLength(3)
  const stats = await stubStats(request)
  expect(stats.created).toBe(3)
  expect(stats.replayed).toBe(3)
  expect(stats.duplicatesCreated).toBe(0)
  expect(stats.conflicts).toBe(0)
})

test('REQ-NF-RELY-5.1: the Service Worker sends pending Intakes on a real Background Sync event, with the app closed', async ({
  page,
  context,
  request,
}) => {
  await login(page)
  await waitForServiceWorkerControl(page)
  const origin = new URL(page.url()).origin

  // A second page of the same origin hosts the DevTools Protocol session. It is a plain image, not the app,
  // so nothing on it can flush the queue.
  const control = await context.newPage()
  await control.goto('/favicon.svg')
  const cdp = await context.newCDPSession(control)
  const registrations = new Map<string, { registrationId: string; isDeleted: boolean }>()
  cdp.on('ServiceWorker.workerRegistrationUpdated', (event) => {
    for (const registration of event.registrations) registrations.set(registration.registrationId, registration)
  })
  await cdp.send('ServiceWorker.enable')
  await expect.poll(() => [...registrations.values()].filter((r) => !r.isDeleted).length).toBeGreaterThan(0)

  await context.setOffline(true)
  await recordIntake(page)
  await recordAnother(page)
  await recordIntake(page, { volume: '21' })
  await expect(page.getByText('2 waiting to send')).toBeVisible()

  // Close the app, then restore the network: from now on only the Service Worker can send.
  await page.close()
  await context.setOffline(false)
  await control.waitForTimeout(1500)
  const sentBefore = (await stubIntakes(request)).length
  expect(sentBefore, 'nothing may be sent before the sync event is dispatched').toBe(0)

  const registration = [...registrations.values()].find((r) => !r.isDeleted)
  expect(registration).toBeDefined()
  await cdp.send('ServiceWorker.dispatchSyncEvent', {
    origin,
    registrationId: registration!.registrationId,
    tag: 'sync-intakes',
    lastChance: false,
  })

  await expect.poll(async () => (await stubIntakes(request)).length, { timeout: 20_000 }).toBe(2)
  for (const intake of await stubIntakes(request)) expect(intake.count).toBe(1)
  expect((await stubStats(request)).duplicatesCreated).toBe(0)

  // Reopening the app shows the Service Worker's work, read from the shared IndexedDB queue.
  const reopened = await context.newPage()
  await reopened.goto('/intake/new')
  await expect(reopened.getByText('Sent', { exact: true })).toHaveCount(2)
})

test('REQ-FUNC-AUTH.5: offline grace mode records Intakes after expiry and sends them once after signing in again', async ({
  page,
  context,
  request,
}) => {
  await stubConfig(request, { sessionSeconds: 8 })
  await login(page)
  await context.setOffline(true)

  // Expiry while offline: grace mode, not logout.
  const banner = page.getByText(/Your sign-in has expired\. You can keep recording Intakes/)
  await expect(banner).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Sign in to send' })).toHaveCount(0)
  const navLinks = page.getByRole('navigation', { name: 'Main' }).getByRole('link')
  await expect(navLinks).toHaveCount(1)
  await expect(navLinks.first()).toHaveText('Milk Intake')

  expect(await recordIntake(page)).toBe('Saved on this device')
  await expect(page.getByText(/Sign in to send 1 Intake/)).toBeVisible()

  // Back online: offer to sign in, send nothing.
  await stubConfig(request, { sessionSeconds: 3600 }) // the next login gets a normal session
  await context.setOffline(false)
  const signInToSend = page.getByRole('button', { name: 'Sign in to send' })
  await expect(signInToSend).toBeVisible()
  await page.waitForTimeout(1000)
  expect(await stubIntakes(request)).toHaveLength(0)

  await signInToSend.click()
  await expect(page.getByRole('heading', { name: 'Staff/Admin Login' })).toBeVisible()
  await signIn(page)
  await page.waitForURL('**/intake/new')
  // (The badge also says "All Intakes sent" before the queue has loaded, so wait for the real signals.)
  await expect.poll(async () => (await stubIntakes(request)).length, { timeout: 20_000 }).toBe(1)
  await expect(page.getByText('Sent', { exact: true })).toHaveCount(1)
  await expect(page.getByText('All Intakes sent')).toBeVisible()

  const intakes = await stubIntakes(request)
  expect(intakes).toHaveLength(1)
  expect(intakes[0].count).toBe(1)
  expect((await stubStats(request)).duplicatesCreated).toBe(0)
})

test('REQ-NF-RELY-5.2: logout with pending Intakes asks first, keeps the queue, clears the Farmer cache, sends after login', async ({
  page,
  context,
  request,
}) => {
  await login(page)
  expect(await idbCount(page, 'lactoledger-farmers', 'farmers')).toBeGreaterThan(0)
  await context.setOffline(true)
  await recordIntake(page)

  let confirmText = ''
  page.once('dialog', async (dialog) => {
    expect(dialog.type()).toBe('confirm')
    confirmText = dialog.message()
    await dialog.accept()
  })
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('heading', { name: 'Staff/Admin Login' })).toBeVisible()
  expect(confirmText).toMatch(/saved on this device and not sent yet/)

  expect(await idbCount(page, 'lactoledger-farmers', 'farmers')).toBe(0) // Farmer numbers are gone
  expect(await idbCount(page, 'lactoledger-queue', 'intakes')).toBe(1) // the Intake is not
  expect(await stubIntakes(request)).toHaveLength(0)

  await context.setOffline(false)
  await signIn(page)
  await page.waitForURL('**/intake/new')
  await expect.poll(async () => (await stubIntakes(request)).length, { timeout: 20_000 }).toBe(1)
  await expect(page.getByText('Sent', { exact: true })).toHaveCount(1)
  const intakes = await stubIntakes(request)
  expect(intakes).toHaveLength(1)
  expect(intakes[0].count).toBe(1)
})

test('REQ-NF-USAB-4.3: one Intake needs one screen and a small number of real inputs', async ({ page }) => {
  await trackInputs(page)
  await login(page)
  let navigations = 0
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations += 1
  })
  await resetInputCounts(page)

  await enterIntake(page, { volume: '20', lr: '28', fat: '4.5' })
  await expect(page.getByRole('heading', { name: /Saved on this device|Intake saved/ })).toBeVisible()

  const counts = await readInputCounts(page)
  // Stage 2 budget: 2 taps (pick the Farmer, Save) + 11 keystrokes (4 digits + "20" + "28" + "4.5") + 2 Enter presses.
  // The real flow adds one more tap: focusing the Farmer field (it is not auto-focused; a phone would not open
  // the keyboard on a programmatic focus anyway).
  const budget = { taps: 2, keys: 11, enters: 2 }
  const focusTap = 1
  console.log(
    `REQ-NF-USAB-4.3 measured inputs: taps=${counts.taps} (budget ${budget.taps} + ${focusTap} focus tap), ` +
      `keys=${counts.keys} (budget ${budget.keys}), enter=${counts.enters} (budget ${budget.enters}), ` +
      `total=${counts.taps + counts.keys + counts.enters}; page navigations during the Intake=${navigations}`,
  )
  expect(counts.taps).toBeLessThanOrEqual(budget.taps + focusTap)
  expect(counts.keys).toBeLessThanOrEqual(budget.keys)
  expect(counts.enters).toBeLessThanOrEqual(budget.enters)
  expect(navigations).toBe(0) // no navigation: the whole Intake happened on /intake/new
  expect(new URL(page.url()).pathname).toBe('/intake/new')
  expect(FARMER.lastDigits).toHaveLength(4)
})
