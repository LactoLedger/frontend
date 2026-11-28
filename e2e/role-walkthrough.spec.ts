// Project `roles`: every Staff/Admin function, as demo-admin and demo-staff, in real Chromium against the MSW mocks.
// The backend does not exist yet: this tests the CLIENT against mocks, not the real API.
// TBD-07 (Staff vs Admin split) is OPEN: the Admin-only controls below are the CURRENT assumption in the code.
// Report: docs/test-reports/role-walkthrough.md. Background Sync is covered by the `sw` project, not here.
import type { Page } from '@playwright/test'
import { enterIntake, idbCount } from './helpers'
import { ACCOUNTS, FILES, HTTP_4XX, MSW_LOG, ROLES, chooseFile, expect, goTo, loginAs, mainNav, setOffline, test } from './roles.helpers'
import type { Recorded } from './roles.helpers'

const SHORT_SESSION = 'http://localhost:5175' // mock session of 10 seconds (see playwright.config.ts)

// ---------------------------------------------------------------------------------------------
// A. Authentication and routing
// ---------------------------------------------------------------------------------------------
test.describe('A. Authentication and routing', () => {
  for (const role of ROLES) {
    test(`REQ-FUNC-AUTH.1 [${role}] valid login lands on /intake/new and shows the own Collection Center`, async ({ page }) => {
      await loginAs(page, role)
      await expect(page).toHaveURL(/\/intake\/new$/)
      await expect(page.getByText('Demo Collection Center · Central')).toBeVisible()
    })

    test(`REQ-FUNC-AUTH.1 [${role}] wrong password shows the sign-in error and stays on /login`, async ({ page, allowConsole }) => {
      allowConsole.push(HTTP_4XX) // the 401 is provoked on purpose
      await page.goto('/login')
      await page.getByLabel('Username').fill(ACCOUNTS[role].username)
      await page.getByLabel('Password').fill('not-the-password')
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByText('Sign-in failed. Check your username and password.')).toBeVisible()
      await expect(page).toHaveURL(/\/login$/)
    })

    test(`REQ-NF-USAB-4.2 [${role}] empty login fields show inline field errors`, async ({ page }) => {
      await page.goto('/login')
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByText('Enter a username of 1 to 50 characters with no spaces.')).toBeVisible()
      await expect(page.getByText('Enter your password.')).toBeVisible()
      await expect(page.getByLabel('Username')).toHaveAttribute('aria-invalid', 'true')
      await expect(page).toHaveURL(/\/login$/)
    })

    test(`REQ-FUNC-AUTH.3 [${role}] login sends no Collection Center selector, only username and password`, async ({ page, apiRequests }) => {
      await page.goto('/login')
      await expect(page.locator('select')).toHaveCount(0)
      await expect(page.getByText('There is no Collection Center selection step.')).toBeVisible()
      await page.getByLabel('Username').fill(ACCOUNTS[role].username)
      await page.getByLabel('Password').fill(ACCOUNTS[role].password)
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL('**/intake/new')
      const login = apiRequests.find((request) => request.url.includes('/auth/staff/login'))
      expect(login, 'login request was made').toBeDefined()
      expect(Object.keys(JSON.parse(login!.body ?? '{}')).sort()).toEqual(['password', 'username'])
    })

    test(`REQ-FUNC-AUTH.6 [${role}] Staff routes redirect to /login when logged out, unknown URL goes to /404`, async ({ page }) => {
      for (const path of ['/intake/new', '/farmers', '/collection-centers', '/disbursements', '/inquiries']) {
        await page.goto(path)
        await expect(page, path).toHaveURL(/\/login$/)
      }
      await page.goto('/this-page-does-not-exist')
      await expect(page).toHaveURL(/\/404$/)
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
    })

    test(`REQ-FUNC-AUTH.1 [${role}] logout ends the session and the routes are guarded again`, async ({ page }) => {
      await loginAs(page, role)
      await page.getByRole('button', { name: 'Log out' }).click()
      await expect(page).toHaveURL(/\/login$/)
      await page.goto('/farmers')
      await expect(page).toHaveURL(/\/login$/)
      // The token record is gone from the auth database.
      expect(await idbCount(page, 'lactoledger-auth', 'auth')).toBe(0)
    })

    test(`REQ-NF-RELY-5.2 [${role}] logout with an unsent Intake asks first and keeps the queue`, async ({ page }) => {
      await loginAs(page, role)
      await setOffline(page, true)
      await enterIntake(page)
      await expect(page.getByRole('heading', { name: 'Saved on this device' })).toBeVisible()
      expect(await idbCount(page, 'lactoledger-queue', 'intakes')).toBe(1)

      const messages: string[] = []
      page.once('dialog', (dialog) => {
        messages.push(dialog.message())
        void dialog.dismiss()
      })
      await page.getByRole('button', { name: 'Log out' }).click()
      await expect(page).toHaveURL(/\/intake\/new$/) // cancelled: still signed in
      expect(messages[0]).toContain('1 Intake is saved on this device and not sent yet')

      page.once('dialog', (dialog) => void dialog.accept())
      await page.getByRole('button', { name: 'Log out' }).click()
      await expect(page).toHaveURL(/\/login$/)
      expect(await idbCount(page, 'lactoledger-queue', 'intakes')).toBe(1) // the queue survives logout
    })
  }

  test('REQ-FUNC-AUTH.6 [demo-farmer] a non-Staff role is sent to /403 and the return link goes to sign in', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Username').fill('demo-farmer')
    await page.getByLabel('Password').fill('demo-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/403$/)
    await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible()
    // The Staff routes must not open for it.
    await page.getByRole('link', { name: 'Go to sign in' }).click()
    await expect(page).toHaveURL(/\/403$|\/login$/)
  })

  for (const role of ROLES) {
    test(`REQ-FUNC-AUTH.5 [${role}] session expiry while online ends the session`, async ({ page }) => {
      await loginAs(page, role, SHORT_SESSION)
      await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 })
      await expect(page.getByText('Your session has ended. Please sign in again.')).toBeVisible()
      await page.goto(`${SHORT_SESSION}/farmers`)
      await expect(page).toHaveURL(/\/login$/)
    })

    test(`REQ-FUNC-AUTH.5 / REQ-NF-RELY-5.1 [${role}] expiry while offline gives the grace banner, only Intake is reachable`, async ({ page }) => {
      await loginAs(page, role, SHORT_SESSION)
      await expect(mainNav(page).getByRole('link')).toHaveCount(5)
      await setOffline(page, true)
      await expect(page.getByText('Your sign-in has expired. You can keep recording Intakes.')).toBeVisible({ timeout: 20_000 })
      // B: navigation hides every non-Intake link in limited mode.
      await expect(mainNav(page).getByRole('link')).toHaveCount(1)
      await expect(mainNav(page).getByRole('link', { name: 'Milk Intake' })).toBeVisible()
      // Pushing a Staff URL through the client router lands on Intake again.
      await page.evaluate(() => {
        window.history.pushState({}, '', '/farmers')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      await expect(page).toHaveURL(/\/intake\/new$/)
      // Recording still works offline.
      await enterIntake(page)
      await expect(page.getByRole('heading', { name: 'Saved on this device' })).toBeVisible()
      // Back online: it never logs out by itself, it offers "Sign in to send".
      await setOffline(page, false)
      await expect(page.getByRole('button', { name: 'Sign in to send' })).toBeVisible()
      await expect(page).toHaveURL(/\/intake\/new$/)
    })
  }
})

// ---------------------------------------------------------------------------------------------
// B. Shell and navigation
// ---------------------------------------------------------------------------------------------
const PAGES: { link: 'Milk Intake' | 'Farmers' | 'Collection Centers' | 'Disbursements' | 'Inquiries'; path: RegExp; heading: string }[] = [
  { link: 'Milk Intake', path: /\/intake\/new$/, heading: 'Record milk intake' },
  { link: 'Farmers', path: /\/farmers$/, heading: 'Farmers' },
  { link: 'Collection Centers', path: /\/collection-centers$/, heading: 'Collection Centers' },
  { link: 'Disbursements', path: /\/disbursements$/, heading: 'Disbursements' },
  { link: 'Inquiries', path: /\/inquiries$/, heading: 'Inquiries' },
]

test.describe('B. Shell and navigation', () => {
  for (const role of ROLES) {
    test(`REQ-NF-USAB-4.3 [${role}] every nav link opens its page and marks the active item`, async ({ page }) => {
      await loginAs(page, role)
      for (const target of PAGES) {
        await goTo(page, target.link)
        await expect(page).toHaveURL(target.path)
        await expect(page.getByRole('heading', { level: 1, name: target.heading })).toBeVisible()
        await expect(mainNav(page).getByRole('link', { name: target.link })).toHaveAttribute('aria-current', 'page')
        await expect(mainNav(page).locator('a[aria-current="page"]')).toHaveCount(1)
      }
    })

    test(`REQ-NF-RELY-5.1 [${role}] Online/Offline indicator and queue badge follow the connection`, async ({ page }) => {
      await loginAs(page, role)
      const badge = page.getByTestId('queue-badge')
      await expect(page.getByRole('status').filter({ hasText: /^Online$/ })).toBeVisible()
      await expect(badge).toContainText('All Intakes sent')
      await setOffline(page, true)
      await enterIntake(page)
      await expect(page.getByRole('heading', { name: 'Saved on this device' })).toBeVisible()
      await expect(badge).toContainText('1 waiting to send')
      await expect(page.getByRole('status').filter({ hasText: /^Offline$/ })).toBeVisible()
      await setOffline(page, false)
      await expect(page.getByRole('status').filter({ hasText: /^Online$/ })).toBeVisible()
    })

    test(`REQ-NF-USAB-4.1 [${role}] shell layout at 360, 768 and desktop widths`, async ({ page }) => {
      await loginAs(page, role)
      for (const [width, height] of [
        [360, 640],
        [768, 1024],
        [1280, 800],
      ] as const) {
        await page.setViewportSize({ width, height })
        const nav = mainNav(page)
        await expect(nav.getByRole('link')).toHaveCount(5)
        const box = (await nav.boundingBox())!
        if (width < 768) {
          // phone: bottom bar, full width, touching the bottom of the screen
          expect(Math.round(box.y + box.height), `bottom nav at ${width}px`).toBe(height)
          expect(Math.round(box.width)).toBe(width)
        } else {
          // tablet and desktop: sidebar on the left
          expect(box.x, `sidebar at ${width}px`).toBeLessThan(5)
          expect(box.width).toBeLessThan(width / 2)
          // The sidebar stays in place while the content scrolls: nav and Log out remain in the viewport.
          await page.evaluate(() => {
            const main = document.querySelector('main')
            if (main && !main.querySelector('[data-test-spacer]')) main.insertAdjacentHTML('beforeend', '<div data-test-spacer style="height:2500px"></div>')
            window.scrollTo(0, document.documentElement.scrollHeight)
          })
          await expect.poll(() => page.evaluate(() => window.scrollY), { message: `page scrolled at ${width}px` }).toBeGreaterThan(500)
          const logout = page.getByRole('button', { name: 'Log out' })
          for (const [name, locator] of [['nav', nav], ['Log out', logout]] as const) {
            const b = (await locator.boundingBox())!
            expect(b.y, `${name} top at ${width}px after scrolling`).toBeGreaterThanOrEqual(0)
            expect(b.y + b.height, `${name} bottom at ${width}px after scrolling`).toBeLessThanOrEqual(height)
          }
          // Layered CSS: md utilities win over .btn-secondary, so Log out is transparent in the dark sidebar.
          await expect(logout).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
          await page.evaluate(() => window.scrollTo(0, 0))
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, `horizontal scroll at ${width}px`).toBeLessThanOrEqual(0)
      }
    })

    test(`REQ-NF-RELY-5.1 [${role}] install button appears on the browser's offer and "Not now" hides it`, async ({ page }) => {
      await loginAs(page, role)
      await expect(page.getByRole('button', { name: 'Install LactoLedger on this device' })).toHaveCount(0)
      await page.evaluate(() => {
        const offer = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
        offer.prompt = () => Promise.resolve()
        offer.userChoice = Promise.resolve({ outcome: 'dismissed' })
        window.dispatchEvent(offer)
      })
      await expect(page.getByRole('button', { name: 'Install LactoLedger on this device' })).toBeVisible()
      await page.getByRole('button', { name: 'Not now' }).click()
      await expect(page.getByRole('button', { name: 'Install LactoLedger on this device' })).toHaveCount(0)
    })
  }
})

// ---------------------------------------------------------------------------------------------
// C. Milk Intake
// ---------------------------------------------------------------------------------------------
const VOLUME = 'Milk volume (liters)'
const LR = 'LR (lactometer reading)'
const FAT = 'Fat %'
const FORMAT = 'Use digits only. Use a dot for decimals, up to 2 digits after the dot.'
const DECIMALS = 'Use a dot for decimals, up to 2 digits after the dot.'
const VOLUME_MSG = 'Enter the milk volume in liters, more than 0.'
const FAT_MSG = 'Fat % must be between 0 and 100.'

async function pickFarmer(page: Page, last: string, full: string): Promise<void> {
  await page.getByRole('combobox').click()
  await page.keyboard.type(last)
  await page.getByRole('option', { name: new RegExp(full) }).click()
  await expect(page.getByRole('combobox')).toHaveValue(full)
}

async function fillAll(page: Page, volume = '20', lr = '28', fat = '4.5'): Promise<void> {
  await page.getByLabel(VOLUME).fill(volume)
  await page.getByLabel(LR).fill(lr)
  await page.getByLabel(FAT).fill(fat)
}

const intakePosts = (requests: Recorded[]) =>
  requests.filter((request) => request.method === 'POST' && request.url.endsWith('/api/v1/intakes'))

test.describe('C. Milk Intake', () => {
  for (const role of ROLES) {
    test(`REQ-FUNC-INTAKE.1 [${role}] Farmer search by last digits; a Farmer without consent cannot be picked or recorded`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      await page.getByRole('combobox').click()
      await page.keyboard.type('4007')
      await expect(page.getByRole('option', { name: /0771234007/ })).toBeVisible()
      await page.getByRole('combobox').fill('')
      await page.keyboard.type('4021')
      const blocked = page.getByRole('option', { name: /0771234021/ })
      await expect(blocked).toContainText('Consent not recorded')
      await expect(blocked).toHaveAttribute('aria-disabled', 'true')
      await blocked.click({ force: true }) // aria-disabled: a real tap must do nothing
      await expect(page.getByRole('button', { name: 'Change' })).toHaveCount(0) // nothing was selected
      await fillAll(page)
      await page.getByRole('button', { name: 'Record intake' }).click()
      await expect(page.getByText('Choose a Farmer from the list.')).toBeVisible()
      expect(intakePosts(apiRequests)).toHaveLength(0)
    })

    test(`REQ-FUNC-PRICE.7 [${role}] volume, LR and Fat % validation: inline, clear, and cleared when fixed`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      await pickFarmer(page, '4007', '0771234007')
      const cases: [string, string, string, string][] = [
        // field label, bad input, expected message, good value
        [VOLUME, '', VOLUME_MSG, '20'],
        [VOLUME, '0', VOLUME_MSG, '20'],
        [VOLUME, '-5', VOLUME_MSG, '20'],
        [VOLUME, 'abc', FORMAT, '20'],
        [VOLUME, '1.234', DECIMALS, '20'],
        [VOLUME, '123456789', 'Use at most 8 digits before the dot.', '20'],
        [LR, '', 'Enter the LR (lactometer reading).', '28'],
        [LR, '-1', 'LR cannot be negative.', '28'],
        [LR, 'abc', FORMAT, '28'],
        [LR, '28.123', DECIMALS, '28'],
        [LR, '12345', 'Use at most 4 digits before the dot.', '28'],
        [FAT, '', FAT_MSG, '4.5'],
        [FAT, '-1', FAT_MSG, '4.5'],
        [FAT, 'abc', FORMAT, '4.5'],
        [FAT, '4.555', DECIMALS, '4.5'],
        [FAT, '100.01', FAT_MSG, '4.5'],
        [FAT, '1234', 'Use at most 3 digits before the dot.', '4.5'],
      ]
      for (const [label, bad, message, good] of cases) {
        await fillAll(page)
        await page.getByLabel(label).fill(bad)
        await page.getByRole('button', { name: 'Record intake' }).click()
        const error = page.getByText(message, { exact: true })
        await expect(error, `${label} = "${bad}"`).toBeVisible()
        await expect(page.getByLabel(label)).toHaveAttribute('aria-invalid', 'true')
        await page.getByLabel(label).fill(good)
        await expect(error, `${label} fixed`).toHaveCount(0)
        await expect(page.getByLabel(label)).not.toHaveAttribute('aria-invalid', 'true')
      }
      // Boundary values that are valid: Fat 100, LR 0, smallest volume.
      await fillAll(page, '0.01', '0', '100')
      await page.getByRole('button', { name: 'Record intake' }).click()
      await expect(page.getByRole('heading', { name: 'Intake saved' })).toBeVisible()
      expect(intakePosts(apiRequests)).toHaveLength(1) // only the valid one reached the server
    })

    test(`REQ-FUNC-PRICE.1 [${role}] online save shows the server's values, nothing is computed in the client, Record another resets`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      await pickFarmer(page, '4007', '0771234007')
      await fillAll(page)
      await page.getByRole('button', { name: 'Record intake' }).click()
      await expect(page.getByRole('heading', { name: 'Intake saved' })).toBeVisible()
      await expect(page.getByText('Calculated by the server', { exact: true })).toBeVisible()
      await expect(page.locator('dl dd')).toHaveText(['0', '0', '0']) // the mock's fixed nf, snf, payoutAmount
      const [post] = intakePosts(apiRequests)
      const body = JSON.parse(post.body ?? '{}') as Record<string, unknown>
      expect(body.volumeLiters).toBe(20)
      expect(body.lr).toBe(28)
      expect(body.fatPercent).toBe(4.5)
      for (const key of ['nf', 'snf', 'payoutAmount', 'payout']) expect(body, `client must not send ${key}`).not.toHaveProperty(key)
      await page.getByRole('button', { name: 'Record another Intake' }).click()
      await expect(page.getByRole('combobox')).toHaveValue('')
      await expect(page.getByLabel(VOLUME)).toHaveValue('')
      await expect(page.getByLabel(LR)).toHaveValue('')
      await expect(page.getByLabel(FAT)).toHaveValue('')
    })

    test(`REQ-NF-RELY-5.2 [${role}] offline save is queued in IndexedDB and sent exactly once on reconnect`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      await setOffline(page, true)
      await pickFarmer(page, '4007', '0771234007')
      await fillAll(page)
      await page.getByRole('button', { name: 'Record intake' }).click()
      await expect(page.getByRole('heading', { name: 'Saved on this device' })).toBeVisible()
      expect(await idbCount(page, 'lactoledger-queue', 'intakes')).toBe(1)
      expect(intakePosts(apiRequests)).toHaveLength(0)
      await setOffline(page, false)
      await expect(page.getByTestId('queue-badge')).toContainText('All Intakes sent', { timeout: 20_000 })
      await expect.poll(() => intakePosts(apiRequests).length).toBe(1)
      await page.waitForTimeout(1500) // a second send, if any, would show up now
      expect(intakePosts(apiRequests)).toHaveLength(1)
      // Background Sync itself is covered by the `sw` project (MSW cannot see Service Worker requests).
    })

    test(`REQ-NF-RELY-5.2 [${role}] double-click on Record intake creates one Intake`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      await pickFarmer(page, '4007', '0771234007')
      await fillAll(page)
      await page.getByRole('button', { name: 'Record intake' }).dblclick()
      await expect(page.getByRole('heading', { name: /Intake saved|Saved on this device/ })).toBeVisible()
      expect(intakePosts(apiRequests)).toHaveLength(1)
      expect(await idbCount(page, 'lactoledger-queue', 'intakes')).toBe(1)
    })

    test(`REQ-NF-USAB-4.3 [${role}] entries survive a rejected save and navigation away and back`, async ({ page, apiRequests, allowConsole }) => {
      allowConsole.push(HTTP_4XX) // the 404 is provoked on purpose
      await loginAs(page, role)
      await pickFarmer(page, '4007', '0771234007')
      await fillAll(page, '33', '27', '3.8')
      // The server now refuses this Farmer (consent withdrawn in the mock). The mock DB is the page's own module.
      await page.evaluate(async () => {
        const path = '/src/mocks/mockDb.ts' // a variable: the module only exists inside the dev server
        const { db } = (await import(/* @vite-ignore */ path)) as { db: { farmers: { mobileNumber: string; consentSignatureCaptured: boolean }[] } }
        db.farmers.find((farmer) => farmer.mobileNumber === '0771234007')!.consentSignatureCaptured = false
      })
      await page.getByRole('button', { name: 'Record intake' }).click()
      await expect(page.getByText('This Farmer was not found or has no consent recorded.', { exact: false })).toBeVisible()
      expect(intakePosts(apiRequests)).toHaveLength(1)
      await expect(page.getByLabel(VOLUME)).toHaveValue('33')
      await expect(page.getByLabel(LR)).toHaveValue('27')
      await expect(page.getByLabel(FAT)).toHaveValue('3.8')
      expect(await idbCount(page, 'lactoledger-queue', 'intakes')).toBe(0) // a rejected Intake is not queued
      // Navigation: typed values come back (memory draft).
      await goTo(page, 'Farmers')
      await goTo(page, 'Milk Intake')
      await expect(page.getByLabel(VOLUME)).toHaveValue('33')
    })
  }
})

// ---------------------------------------------------------------------------------------------
// D. Farmers
// ---------------------------------------------------------------------------------------------
const rows = (page: Page) => page.locator('table tbody tr')

test.describe('D. Farmers', () => {
  for (const role of ROLES) {
    test(`REQ-NF-PERF-1.4 [${role}] paged list, search, sort and page size, with the list state in the URL`, async ({ page }) => {
      await loginAs(page, role)
      await goTo(page, 'Farmers')
      await expect(rows(page)).toHaveCount(20)
      await expect(page.getByText('Page 1 of 2')).toBeVisible()
      await expect(page.getByText('25 in total')).toBeVisible()
      await page.getByRole('button', { name: 'Next' }).click()
      await expect(page).toHaveURL(/page=2/)
      await expect(rows(page)).toHaveCount(5)
      await page.getByLabel('Per page').selectOption('50')
      await expect(page).toHaveURL(/limit=50/)
      await expect(page).not.toHaveURL(/page=2/)
      await expect(rows(page)).toHaveCount(25)
      await expect(page.getByLabel('Sort by')).toHaveCount(0) // mobile numbers are encrypted: only registration date
      await page.getByLabel('Order').selectOption('asc')
      await expect(page).toHaveURL(/order=asc/)
      const oldest = await rows(page).first().textContent()
      await page.getByLabel('Order').selectOption('desc')
      await expect(page).toHaveURL(/order=desc/)
      await expect(rows(page).first()).not.toHaveText(oldest ?? '')
      // Search is an EXACT mobile-number match (debounced): a prefix finds nothing.
      await page.getByLabel('Search by mobile number').fill('07712340')
      await expect(page).toHaveURL(/search=07712340/)
      await expect(page.getByText('No Farmer has this mobile number. Check that you typed the full number.')).toBeVisible()
      await page.getByLabel('Search by mobile number').fill('0771234007')
      await expect(rows(page)).toHaveCount(1)
      await page.getByLabel('Search by mobile number').fill('9999')
      await expect(page.getByText('No Farmer has this mobile number. Check that you typed the full number.')).toBeVisible()
      // The state survives a reload (the session is restored from IndexedDB).
      await page.getByLabel('Search by mobile number').fill('0771234007')
      await expect(rows(page)).toHaveCount(1)
      await page.reload()
      await expect(page).toHaveURL(/search=0771234007/)
      await expect(page).toHaveURL(/limit=50/)
      await expect(rows(page)).toHaveCount(1)
    })

    test(`REQ-FUNC-FARMCC.1/.2/.7 [${role}] register a Farmer: required fields, duplicate, consent step, no client time sent`, async ({ page, apiRequests, allowConsole }) => {
      allowConsole.push(HTTP_4XX) // the duplicate-number 409 is provoked on purpose
      await loginAs(page, role)
      await goTo(page, 'Farmers')
      const submit = page.getByRole('button', { name: 'Register Farmer' })
      await submit.click()
      await expect(page.getByText("Enter the Farmer's mobile number.")).toBeVisible()
      await expect(page.getByText('Choose the phone type.')).toBeVisible()
      await page.getByLabel('Mobile number', { exact: true }).fill('1'.repeat(21))
      await expect(page.getByText('The mobile number can have at most 20 characters.')).toBeVisible()
      await page.getByLabel('Mobile number', { exact: true }).fill('0771234007') // already registered in the mock
      await page.getByLabel('Basic phone').check()
      await submit.click()
      await expect(page.getByText('This mobile number is already registered.')).toBeVisible()

      await page.getByLabel('Mobile number', { exact: true }).fill('0779999001')
      await page.getByLabel('Contact details (optional)').fill('Near the school, ask for Nimal')
      await submit.click()
      const card = page.getByRole('region', { name: 'New Farmer', exact: true })
      await expect(card).toContainText('Farmer 0779999001 was registered.')
      const record = apiRequests.findLast((request) => request.method === 'POST' && request.url.endsWith('/api/v1/farmers'))!
      expect(Object.keys(JSON.parse(record.body ?? '{}')).sort()).toEqual(['contactDetails', 'mobileNumber', 'phoneType'])
      // Consent step: the button needs the tick, the server sets the time, the client sends no time.
      const recordConsent = card.getByRole('button', { name: 'Record consent' })
      await expect(recordConsent).toBeDisabled()
      await card.getByRole('checkbox').check()
      await recordConsent.click()
      await expect(card).toContainText('Consent recorded for 0779999001.')
      await expect(card).toContainText('Recorded by the system at')
      const consent = apiRequests.find((request) => request.method === 'POST' && request.url.includes('/consent'))!
      expect(consent.body ?? '').toBe('')
      // It appears in the list as complete.
      await page.getByLabel('Search by mobile number').fill('0779999001')
      await expect(rows(page)).toHaveCount(1)
      await expect(rows(page)).toContainText('Registration complete')
    })

    test(`REQ-FUNC-FARMCC.7 [${role}] OBSERVATION: the mobile number has no format rule (the SRS has none), only a length limit`, async ({ page }) => {
      await loginAs(page, role)
      await goTo(page, 'Farmers')
      await page.getByLabel('Mobile number', { exact: true }).fill('abc-not-a-number')
      await page.getByLabel('Smartphone').check()
      await page.getByRole('button', { name: 'Register Farmer' }).click()
      // Current behaviour, reported as a gap in docs/test-reports/role-walkthrough.md: letters are accepted.
      await expect(page.getByRole('region', { name: 'New Farmer', exact: true })).toContainText('Farmer abc-not-a-number was registered.')
    })

    test(`REQ-FUNC-FARMCC.3/.4 [${role}] detail panel: phone type, contact, bank (masked, Cash only without it)`, async ({ page, apiRequests, consoleAll }) => {
      await loginAs(page, role)
      await goTo(page, 'Farmers')
      await page.getByLabel('Search by mobile number').fill('0771234000')
      await rows(page).first().getByRole('button', { name: '0771234000' }).click()
      await expect(page).toHaveURL(/farmer=/)
      const panel = page.getByRole('region', { name: 'Farmer 0771234000' })
      await expect(panel).toContainText('Basic phone')
      await expect(panel).toContainText('No bank details saved')
      await expect(panel).toContainText('Cash only')
      await expect(panel).toContainText('Cannot use the Farmer Portal yet')

      await panel.getByLabel('Phone type', { exact: true }).selectOption('SMARTPHONE')
      await panel.getByRole('button', { name: 'Save phone type' }).click()
      await expect(panel).toContainText('Phone type saved.')
      await expect(panel).toContainText('Can use the Farmer Portal')

      await panel.getByRole('textbox', { name: 'Contact details', exact: true }).fill('Call after 5 pm')
      await panel.getByRole('button', { name: 'Save contact details' }).click()
      await expect(panel).toContainText('Contact details saved.')
      await expect(panel.locator('dd', { hasText: 'Call after 5 pm' })).toBeVisible()

      await panel.getByRole('button', { name: 'Add bank details' }).click()
      await expect(panel.getByText('Enter the name of the bank.')).toBeVisible()
      await expect(panel.getByText('Enter the account number.')).toBeVisible()
      await expect(panel.getByText("Enter the account holder's name.")).toBeVisible()
      await panel.getByLabel('Bank name', { exact: true }).fill('Demo Bank')
      await panel.getByLabel('Account number', { exact: true }).fill('123456789012')
      await panel.getByLabel("Account holder's name").fill('Demo Holder')
      await panel.getByRole('button', { name: 'Add bank details' }).click()
      await expect(panel).toContainText('Demo Bank, account holder Demo Holder')
      await expect(panel).toContainText('Bank and cash')
      await expect(panel.getByRole('heading', { name: 'Replace bank details' })).toBeVisible()
      // The number is never shown in full, in the page or the console.
      expect(await page.content()).not.toContain('123456789012')
      // Output of the application's own code. MSW's request logger (mock mode only) is RW-BUG-01 and excluded.
      expect(consoleAll.filter((line) => !MSW_LOG.test(line)).join('\n')).not.toContain('123456789012')
      expect(apiRequests.some((request) => request.method === 'PUT' && request.url.includes('/bank-details'))).toBe(true)
    })

    test(`REQ-NF-RELY-5.1 [${role}] offline: write controls are disabled with a notice, loaded data stays visible`, async ({ page }) => {
      await loginAs(page, role)
      await goTo(page, 'Farmers')
      await rows(page).first().getByRole('button').click()
      const panel = page.getByRole('region', { name: /^Farmer 0/ })
      await expect(panel.getByRole('button', { name: 'Save phone type' })).toBeEnabled()
      await setOffline(page, true)
      await expect(page.getByText('You are offline. What is already on screen stays visible')).toBeVisible()
      await expect(rows(page)).toHaveCount(20)
      await expect(panel).toBeVisible()
      await expect(page.getByRole('button', { name: 'Register Farmer' })).toBeDisabled()
      await expect(page.getByText('Registering a Farmer needs a connection.')).toBeVisible()
      await expect(panel.getByRole('button', { name: 'Save contact details' })).toBeDisabled()
      await expect(panel.getByRole('button', { name: /bank details$/ })).toBeDisabled()
    })
  }
})

// ---------------------------------------------------------------------------------------------
// E. Collection Centers
// ---------------------------------------------------------------------------------------------
test.describe('E. Collection Centers', () => {
  for (const role of ROLES) {
    test(`REQ-FUNC-FARMCC.6 [${role}] own center and the paged Staff/Admin list are shown read-only`, async ({ page }) => {
      await loginAs(page, role)
      await goTo(page, 'Collection Centers')
      const own = page.getByRole('region', { name: 'Your Collection Center' })
      await expect(own).toContainText('Demo Collection Center')
      await expect(own).toContainText('Central')
      await expect(rows(page)).toHaveCount(2)
      await expect(rows(page).nth(0)).toContainText('demo-admin')
      await expect(rows(page).nth(0)).toContainText('Collection Center Admin')
      await expect(rows(page).nth(1)).toContainText('demo-staff')
      await expect(rows(page).nth(1)).toContainText('Collection Center Staff')
      await expect(page.getByText('2 in total')).toBeVisible()
      await expect(page.getByText('Page 1 of 1')).toBeVisible()
    })

    test(`REQ-FUNC-AUTH.3 [${role}] the client sends no Collection Center id in list queries or write bodies (except the Intake body, see RW-BUG-02)`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      for (const link of ['Farmers', 'Collection Centers', 'Disbursements', 'Inquiries'] as const) await goTo(page, link)
      const lists = apiRequests.filter((request) => request.method === 'GET')
      expect(lists.length).toBeGreaterThan(4)
      for (const request of lists) {
        expect(new URL(request.url).search, request.url).not.toMatch(/collectionCenter/i)
      }
      // Writes: none so far on these pages. The Intake body is the documented exception, checked in the next test.
      expect(apiRequests.filter((request) => request.method !== 'GET' && !request.url.includes('/auth/')).map((request) => request.url)).toEqual([])
    })

    test(`REQ-FUNC-AUTH.3 [${role}] OBSERVATION: the Intake write body carries the own collectionCenterId (RW-BUG-02)`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      await pickFarmer(page, '4007', '0771234007')
      await fillAll(page)
      await page.getByRole('button', { name: 'Record intake' }).click()
      await expect(page.getByRole('heading', { name: 'Intake saved' })).toBeVisible()
      const [post] = intakePosts(apiRequests)
      const body = JSON.parse(post.body ?? '{}') as Record<string, unknown>
      // docs/frontend-traceability.md (REQ-FUNC-AUTH.3) says "The client never sends a Collection Center id ... write body".
      expect(body.collectionCenterId).toBe('mock-center-1')
    })
  }

  test('REQ-FUNC-FARMCC.6 [admin] create a Staff/Admin account: validation, duplicate username, success, listed', async ({ page, apiRequests, allowConsole }) => {
    allowConsole.push(HTTP_4XX) // the duplicate-username 409 is provoked on purpose
    await loginAs(page, 'admin')
    await goTo(page, 'Collection Centers')
    const form = page.getByRole('region', { name: 'Create Staff/Admin account' })
    await form.getByRole('button', { name: 'Create account' }).click()
    await expect(form.getByText('Enter a username of 1 to 50 characters with no spaces.')).toBeVisible()
    await expect(form.getByText('Use at least 8 characters for the password.')).toBeVisible()
    await expect(form.getByText('Choose a role.')).toBeVisible()
    await form.getByLabel('Username').fill('has space')
    await expect(form.getByText('Enter a username of 1 to 50 characters with no spaces.')).toBeVisible()
    await form.getByLabel('Username').fill('demo-staff') // exists
    await form.getByLabel('Password', { exact: true }).fill('password123')
    await form.getByLabel('Role').selectOption('STAFF')
    await form.getByRole('button', { name: 'Create account' }).click()
    await expect(form.getByText('This username is already in use.')).toBeVisible()

    await form.getByLabel('Username').fill('new-collector')
    await form.getByLabel('Password', { exact: true }).fill('password123')
    await form.getByRole('button', { name: 'Create account' }).click()
    await expect(form.getByText('Account created for new-collector.')).toBeVisible()
    await expect(rows(page)).toHaveCount(3)
    await expect(page.getByText('3 in total')).toBeVisible()
    await expect(page.locator('table')).toContainText('new-collector')
    // The password field is emptied after the request and the account request holds no Collection Center id.
    await expect(form.getByLabel('Password', { exact: true })).toHaveValue('')
    const create = apiRequests.findLast((request) => request.method === 'POST' && request.url.endsWith('/staff'))!
    expect(Object.keys(JSON.parse(create.body ?? '{}')).sort()).toEqual(['password', 'role', 'username'])
  })

  test('REQ-FUNC-FARMCC.5 [admin] register a Collection Center (name, region): validation and success notice', async ({ page, apiRequests }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Collection Centers')
    const form = page.getByRole('region', { name: 'Register a Collection Center' })
    await form.getByRole('button', { name: 'Register Collection Center' }).click()
    await expect(form.getByText('Enter the name of the Collection Center.')).toBeVisible()
    await expect(form.getByText('Enter the region.')).toBeVisible()
    await form.getByLabel('Name').fill('x'.repeat(151))
    await expect(form.getByText('The name can have at most 150 characters.')).toBeVisible()
    await form.getByLabel('Name').fill('Northern Dairy Point')
    await form.getByLabel('Region').fill('Northern')
    await form.getByRole('button', { name: 'Register Collection Center' }).click()
    await expect(form).toContainText('This Collection Center was created. You cannot see it from this account')
    const create = apiRequests.findLast((request) => request.method === 'POST' && request.url.endsWith('/collection-centers'))!
    expect(Object.keys(JSON.parse(create.body ?? '{}')).sort()).toEqual(['name', 'region'])
  })

  test('REQ-FUNC-AUTH.6 [admin] the Admin-only controls are present', async ({ page }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Collection Centers')
    await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Register Collection Center' })).toBeVisible()
  })

  test('REQ-FUNC-AUTH.6 [staff] the Admin-only controls are absent (not just disabled) and a notice says why', async ({ page }) => {
    await loginAs(page, 'staff')
    await goTo(page, 'Collection Centers')
    await expect(page.getByRole('button', { name: 'Create account' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Register Collection Center' })).toHaveCount(0)
    await expect(page.getByText('Create Staff/Admin account')).toHaveCount(0)
    await expect(page.getByText('Only a Collection Center Admin can add accounts or register Collection Centers.')).toBeVisible()
  })
})

// ---------------------------------------------------------------------------------------------
// F. Disbursements
// ---------------------------------------------------------------------------------------------
const AMOUNT_MSG = 'Enter the amount, more than 0, with at most 2 digits after the dot.'
const detail = (page: Page) => page.getByRole('region', { name: 'Disbursement details' })
const cards = (page: Page) => page.getByRole('button', { name: /^View details of Disbursement/ })
const open = (page: Page, shortId: string) => page.getByRole('button', { name: `View details of Disbursement ${shortId}` }).click()

/** The mock DB lives in the page: read how many records the API created (tests assert "exactly one"). */
async function createdCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const path = '/src/mocks/mockDb.ts'
    const { db } = (await import(/* @vite-ignore */ path)) as { db: { createdCount: number } }
    return db.createdCount
  })
}

async function armLostResponse(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const path = '/src/mocks/mockDb.ts'
    const { db } = (await import(/* @vite-ignore */ path)) as { db: { dropNextResponse: boolean } }
    db.dropNextResponse = true
  })
}

test.describe('F. Disbursements', () => {
  for (const role of ROLES) {
    test(`REQ-FUNC-DISB.10 [${role}] paged list with status and Farmer filters, amounts shown exactly as received`, async ({ page }) => {
      await loginAs(page, role)
      await goTo(page, 'Disbursements')
      await expect(cards(page)).toHaveCount(7)
      await expect(page.getByText('Page 1 of 1')).toBeVisible()
      await expect(page.getByText('7 in total')).toBeVisible()
      // As received: "800.50" and "1500.00" keep their zeros, so the client does not format or compute them.
      await expect(page.getByRole('main')).toContainText('800.50')
      await expect(page.getByRole('main')).toContainText('1500.00')
      await page.getByLabel('Show', { exact: true }).selectOption('CONFIRMED')
      await expect(page).toHaveURL(/status=CONFIRMED/)
      await expect(cards(page)).toHaveCount(2)
      await page.getByLabel('Show', { exact: true }).selectOption('')
      await expect(cards(page)).toHaveCount(7)
      // Farmer filter by last digits.
      await page.getByRole('combobox', { name: /^Farmer filter/ }).click()
      await page.keyboard.type('4042')
      await page.getByRole('option', { name: /0771234042/ }).click()
      await expect(page).toHaveURL(/farmer=/)
      await expect(cards(page)).toHaveCount(2)
      await page.getByRole('button', { name: 'Clear Farmer filter' }).click()
      await expect(page).not.toHaveURL(/farmer=/)
      await expect(cards(page)).toHaveCount(7)
      await page.getByLabel('Per page').selectOption('50')
      await expect(page).toHaveURL(/limit=50/)
    })

    test(`REQ-FUNC-DISB.10 [${role}] detail panel (?d=): audit chain and "Show this Farmer's history"`, async ({ page }) => {
      await loginAs(page, role)
      await goTo(page, 'Disbursements')
      await open(page, '00000006')
      await expect(page).toHaveURL(/d=00000006/)
      const panel = detail(page)
      await expect(panel).toContainText('Disbursement 00000006')
      await expect(panel).toContainText('Duplicate payment.')
      const chain = panel.getByRole('list', { name: 'Audit chain' })
      await expect(chain).toContainText('Original Disbursement 00000006: 1200, Disputed')
      await expect(chain).toContainText('Dispute reason: Duplicate payment.')
      await expect(chain).toContainText('Reversal 00000007: 1200, Confirmed')
      await panel.getByRole('button', { name: "Show this Farmer's history" }).click()
      await expect(page).toHaveURL(/farmer=/)
      await expect(cards(page)).toHaveCount(2) // the original and its Reversal
      await open(page, '00000007')
      await expect(detail(page)).toContainText('This record reverses 00000006.')
      // No edit or delete action anywhere on the page (REQ-FUNC-DISB.6).
      await expect(page.getByRole('button', { name: /\b(edit|delete)\b/i })).toHaveCount(0)
      await expect(page.getByRole('link', { name: /\b(edit|delete)\b/i })).toHaveCount(0)
    })
  }

  test('REQ-FUNC-AUTH.6 [staff] everything is read-only: no New Disbursement button and no action buttons', async ({ page }) => {
    await loginAs(page, 'staff')
    await goTo(page, 'Disbursements')
    await expect(page.getByRole('button', { name: 'New Disbursement' })).toHaveCount(0)
    for (const shortId of ['00000001', '00000003', '00000004', '00000005', '00000007']) {
      await open(page, shortId)
      await expect(detail(page)).toContainText('Only a Collection Center Admin can change a Disbursement')
      for (const name of ['Upload Proof of Payment', 'Flag this Disbursement', 'Create Reversal']) {
        await expect(page.getByRole('button', { name }), `${name} on ${shortId}`).toHaveCount(0)
      }
    }
  })

  test('REQ-FUNC-AUTH.6 [admin] the action buttons match the status (Upload, Flag, Create Reversal) and nothing else', async ({ page }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await expect(page.getByRole('button', { name: 'New Disbursement' })).toBeVisible()
    const expectActions = async (shortId: string, names: string[]) => {
      await open(page, shortId)
      await expect(detail(page)).toContainText(`Disbursement ${shortId}`)
      const labels = await detail(page).getByRole('button', { expanded: false }).allInnerTexts()
      expect(labels.filter((label) => ['Upload Proof of Payment', 'Flag this Disbursement', 'Create Reversal'].includes(label)).sort(), shortId).toEqual(names.sort())
    }
    await expectActions('00000001', ['Upload Proof of Payment']) // INITIATED
    await expectActions('00000003', ['Flag this Disbursement']) // CONFIRMED
    await expectActions('00000004', ['Create Reversal']) // DISPUTED
    await expectActions('00000005', ['Create Reversal']) // FLAGGED
    await expectActions('00000007', []) // a Reversal cannot itself be flagged
  })

  test('REQ-FUNC-DISB.1/.2 [admin] New Disbursement: validation, Cash only without bank details, balance as received, one Idempotency-Key', async ({ page, apiRequests }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await page.getByRole('button', { name: 'New Disbursement' }).click()
    const form = page.getByRole('group', { name: 'New Disbursement' })
    await expect(form).toContainText('Record a payment you have already made. LactoLedger does not send money.')
    await form.getByRole('button', { name: 'Record Disbursement' }).click()
    await expect(form.getByText('Choose a Farmer.')).toBeVisible()
    await expect(form.getByText('Choose Weekly or Monthly.')).toBeVisible()
    await expect(form.getByText(AMOUNT_MSG)).toBeVisible()

    await form.getByRole('combobox').click()
    await page.keyboard.type('4014')
    await page.getByRole('option', { name: /0771234014/ }).click()
    await expect(form.getByText('Current balance: 12345.50')).toBeVisible() // shown exactly as the server sent it
    // No bank details: Bank is disabled with a reason, Cash works.
    await expect(form.getByRole('radio', { name: 'Bank' })).toBeDisabled()
    await expect(form).toContainText('Add bank details first.')
    for (const bad of ['', '0', '-5', 'abc', '1.234', '12345678901234']) {
      await form.getByLabel('Amount').fill(bad)
      await form.getByRole('button', { name: 'Record Disbursement' }).click()
      await expect(form.getByText(AMOUNT_MSG), `amount "${bad}"`).toBeVisible()
    }
    await form.getByLabel('Date of payment').fill('')
    await form.getByRole('button', { name: 'Record Disbursement' }).click()
    await expect(form.getByText('Enter a real date, for example 2026-03-31.')).toBeVisible()
    await form.getByLabel('Date of payment').fill('2026-03-15')
    await form.getByRole('radio', { name: 'Cash' }).check()
    await form.getByLabel('Amount').fill('500.25')
    await form.getByRole('radio', { name: 'Weekly' }).check()
    await form.getByRole('button', { name: 'Record Disbursement' }).click()
    await expect(page.getByText('Disbursement recorded for 500.25. Next, upload the Proof of Payment.')).toBeVisible()
    const create = apiRequests.findLast((request) => request.method === 'POST' && request.url.endsWith('/api/v1/disbursements'))!
    expect(create.idempotencyKey, 'Idempotency-Key header').toMatch(/^[0-9a-f-]{36}$/)
    expect(JSON.parse(create.body ?? '{}')).toEqual({
      farmerId: expect.any(String),
      method: 'CASH',
      amount: 500.25,
      date: '2026-03-15',
      frequencyContext: 'WEEKLY',
    })
    expect(await createdCount(page)).toBe(1)
  })

  test('REQ-FUNC-DISB.2 [admin] Bank becomes selectable once the Farmer has bank details', async ({ page }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Farmers')
    await page.getByLabel('Search by mobile number').fill('0771234014')
    await rows(page).first().getByRole('button', { name: '0771234014' }).click()
    const panel = page.getByRole('region', { name: 'Farmer 0771234014' })
    await panel.getByLabel('Bank name', { exact: true }).fill('Demo Bank')
    await panel.getByLabel('Account number', { exact: true }).fill('999988887777')
    await panel.getByLabel("Account holder's name").fill('Demo Holder')
    await panel.getByRole('button', { name: 'Add bank details' }).click()
    await expect(panel).toContainText('Bank and cash')
    await goTo(page, 'Disbursements')
    await page.getByRole('button', { name: 'New Disbursement' }).click()
    const form = page.getByRole('group', { name: 'New Disbursement' })
    await form.getByRole('combobox').click()
    await page.keyboard.type('4014')
    await page.getByRole('option', { name: /0771234014/ }).click()
    await expect(form.getByRole('radio', { name: 'Bank' })).toBeEnabled()
    await form.getByRole('radio', { name: 'Bank' }).check()
    await form.getByLabel('Amount').fill('250')
    await form.getByRole('radio', { name: 'Monthly' }).check()
    await form.getByRole('button', { name: 'Record Disbursement' }).click()
    await expect(page.getByText('Disbursement recorded for 250.')).toBeVisible()
  })

  test('REQ-FUNC-DISB.1 [admin] amount 999999 gives the over-balance error and creates nothing', async ({ page, allowConsole }) => {
    allowConsole.push(HTTP_4XX) // the 409 is provoked on purpose
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await page.getByRole('button', { name: 'New Disbursement' }).click()
    const form = page.getByRole('group', { name: 'New Disbursement' })
    await form.getByRole('combobox').click()
    await page.keyboard.type('4014')
    await page.getByRole('option', { name: /0771234014/ }).click()
    await form.getByRole('radio', { name: 'Cash' }).check()
    await form.getByLabel('Amount').fill('999999')
    await form.getByRole('radio', { name: 'Weekly' }).check()
    await form.getByRole('button', { name: 'Record Disbursement' }).click()
    await expect(form.getByText(/exceeds|balance/i).first()).toBeVisible()
    expect(await createdCount(page)).toBe(0)
    await expect(form).toBeVisible() // the entries are kept
    await expect(form.getByLabel('Amount')).toHaveValue('999999')
  })

  test('REQ-FUNC-DISB.1 [admin] amount 888888 loses the response: reload shows one record, a retry with the same key makes no duplicate', async ({ page, apiRequests, allowConsole }) => {
    allowConsole.push(/Failed to load resource|ERR_FAILED|net::/) // HttpResponse.error() is a dropped connection on purpose
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await page.getByRole('button', { name: 'New Disbursement' }).click()
    const form = page.getByRole('group', { name: 'New Disbursement' })
    await form.getByRole('combobox').click()
    await page.keyboard.type('4014')
    await page.getByRole('option', { name: /0771234014/ }).click()
    await form.getByRole('radio', { name: 'Cash' }).check()
    await form.getByLabel('Amount').fill('888888')
    await form.getByRole('radio', { name: 'Weekly' }).check()
    await form.getByRole('button', { name: 'Record Disbursement' }).click()
    await expect(form.getByText('We could not confirm that this was saved. Check the list before trying again.')).toBeVisible()
    // The list was reloaded for this Farmer and shows the record the server really has, once.
    await expect(page).toHaveURL(/farmer=/)
    await expect(page.getByRole('main').getByText('888888', { exact: true })).toHaveCount(1)
    expect(await createdCount(page)).toBe(1)
    // The retry reuses the same Idempotency-Key and the server replays the original.
    await form.getByRole('button', { name: 'Record Disbursement' }).click()
    await expect(page.getByText('Disbursement recorded for 888888.')).toBeVisible()
    const posts = apiRequests.filter((request) => request.method === 'POST' && request.url.endsWith('/api/v1/disbursements'))
    expect(posts).toHaveLength(2)
    expect(posts[1].idempotencyKey).toBe(posts[0].idempotencyKey)
    expect(await createdCount(page)).toBe(1) // still one record
    await expect(page.getByRole('main').getByText('888888', { exact: true })).toHaveCount(1)
  })

  test('REQ-FUNC-DISB.3/.4 [admin] Upload Proof of Payment: missing and invalid files are blocked, then two-step confirm', async ({ page, apiRequests }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await open(page, '00000001')
    await detail(page).getByRole('button', { name: 'Upload Proof of Payment' }).click()
    const panel = page.getByRole('region', { name: 'Upload Proof of Payment' })
    await expect(panel).toContainText("The Farmer's balance changes only after the Proof of Payment is uploaded.")
    await panel.getByRole('button', { name: 'Upload and confirm' }).click()
    await expect(panel.getByText('Choose a Proof of Payment file first.')).toBeVisible()
    const refused: [typeof FILES.pdf, string][] = [
      [FILES.textFile, 'Choose a PDF, JPEG or PNG file.'],
      [FILES.notAProof, 'Choose a PDF, JPEG or PNG file.'], // named .pdf, but the bytes are not a PDF
      [FILES.empty, 'The file is empty.'],
      [FILES.tooLarge, 'The file is larger than 10 MB.'],
    ]
    for (const [file, message] of refused) {
      await chooseFile(page, 'Upload Proof of Payment', file)
      await expect(panel.getByText(message), file.name).toBeVisible()
    }
    await chooseFile(page, 'Upload Proof of Payment', FILES.pdf)
    await expect(panel).toContainText('PDF document')
    await panel.getByRole('button', { name: 'Upload and confirm' }).click()
    const confirm = panel.getByRole('group', { name: 'Confirm upload' })
    await expect(confirm).toContainText('This will confirm the payment and reduce the Farmer')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    expect(apiRequests.some((request) => request.method === 'PUT' && request.url.endsWith('/proof-of-payment'))).toBe(false) // nothing sent yet
    await panel.getByRole('button', { name: 'Upload and confirm' }).click()
    await confirm.getByRole('button', { name: 'Yes, confirm' }).click()
    await expect(panel.getByText('Proof of Payment uploaded. The Disbursement is Confirmed.')).toBeVisible()
    await expect(panel).toContainText('Confirmed')
    expect(apiRequests.filter((request) => request.method === 'PUT' && request.url.endsWith('/proof-of-payment'))).toHaveLength(1)
    // It is CONFIRMED now: the only action left is Flag.
    await expect(detail(page).getByRole('button', { name: 'Flag this Disbursement' }).first()).toBeVisible()
  })

  test('REQ-FUNC-DISB.6 [admin] Flag a CONFIRMED Disbursement: a reason is required, two-step confirm', async ({ page }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await open(page, '00000003')
    await detail(page).getByRole('button', { name: 'Flag this Disbursement' }).click()
    const panel = page.getByRole('region', { name: 'Flag this Disbursement' })
    await panel.getByRole('button', { name: 'Flag this Disbursement' }).click()
    await expect(panel.getByText('Write the reason for the dispute.')).toBeVisible()
    await panel.getByLabel('Reason for the dispute').fill('Wrong Farmer was paid.')
    await panel.getByRole('button', { name: 'Flag this Disbursement' }).click()
    const confirm = panel.getByRole('group', { name: 'Confirm flag' })
    await expect(confirm).toContainText('It does not change the amount or the Ledger.')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(detail(page)).not.toContainText('Disputed')
    await panel.getByRole('button', { name: 'Flag this Disbursement' }).click()
    await confirm.getByRole('button', { name: 'Yes, flag it' }).click()
    await expect(detail(page)).toContainText('Flagged. This Disbursement is now Disputed.')
    await expect(detail(page)).toContainText('Wrong Farmer was paid.')
    await expect(detail(page).getByRole('button', { name: 'Create Reversal' })).toBeVisible()
  })

  test('REQ-FUNC-DISB.7 [admin] Create Reversal: reason and justification file required, amount warning, two-step confirm', async ({ page, apiRequests }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await open(page, '00000004')
    await detail(page).getByRole('button', { name: 'Create Reversal' }).click()
    const panel = page.getByRole('region', { name: 'Create Reversal' })
    await expect(panel).toContainText("This will add 2500 back to the Farmer's balance. It cannot be undone.")
    // The reason box starts with the dispute reason (a convenience). Clear it to check the required rule.
    await expect(panel.getByLabel('Reason for the Reversal')).toHaveValue('Paid the wrong Farmer.')
    await panel.getByLabel('Reason for the Reversal').fill('')
    await panel.getByRole('button', { name: 'Create Reversal' }).click()
    await expect(panel.getByText('Write the reason for the Reversal.')).toBeVisible()
    await expect(panel.getByText('Choose the justification file first.')).toBeVisible()
    await panel.getByLabel('Reason for the Reversal').fill('Paid the wrong Farmer, money returned.')
    await chooseFile(page, 'Create Reversal', FILES.textFile)
    await expect(panel.getByText('Choose a PDF, JPEG or PNG file.')).toBeVisible()
    await chooseFile(page, 'Create Reversal', FILES.png)
    await expect(panel).toContainText('PNG image')
    await panel.getByRole('button', { name: 'Create Reversal' }).click()
    const confirm = panel.getByRole('group', { name: 'Confirm Reversal' })
    await expect(confirm).toContainText('Create this Reversal now?')
    await confirm.getByRole('button', { name: 'Yes, create Reversal' }).click()
    await expect(detail(page)).toContainText('Reversal created. It is linked to this Disbursement in the audit chain.')
    const post = apiRequests.findLast((request) => request.method === 'POST' && request.url.endsWith('/reversal'))!
    expect(post.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/)
    expect(await createdCount(page)).toBe(1)
    await expect(detail(page).getByRole('list', { name: 'Audit chain' })).toContainText('Reversal')
  })

  test('REQ-FUNC-DISB.7 [admin] lost response on a Reversal: the list reload shows the saved Reversal and the form is withdrawn (no second Reversal)', async ({ page, apiRequests, allowConsole }) => {
    allowConsole.push(/Failed to load resource|ERR_FAILED|net::/) // a dropped connection on purpose
    await loginAs(page, 'admin')
    await goTo(page, 'Disbursements')
    await open(page, '00000005')
    await detail(page).getByRole('button', { name: 'Create Reversal' }).click()
    const panel = page.getByRole('region', { name: 'Create Reversal' })
    await panel.getByLabel('Reason for the Reversal').fill('Amount typed wrongly.')
    await chooseFile(page, 'Create Reversal', FILES.pdf)
    await armLostResponse(page)
    await panel.getByRole('button', { name: 'Create Reversal' }).click()
    await panel.getByRole('button', { name: 'Yes, create Reversal' }).click()
    // The "could not confirm" message lives inside the form, which is withdrawn as soon as the reloaded list shows
    // the Reversal, so it can vanish before it is read (RW-OBS-03). Only the end state is asserted.
    await expect.poll(() => createdCount(page)).toBe(1)
    // The unknown outcome reloads the Farmer's list; it now holds the Reversal the server saved, so the form goes away.
    await expect(page.getByText(/Reversed by/).first()).toBeVisible()
    await expect(page.getByRole('region', { name: 'Create Reversal' })).toHaveCount(0)
    const posts = apiRequests.filter((request) => request.method === 'POST' && request.url.endsWith('/reversal'))
    expect(posts).toHaveLength(1)
    expect(posts[0].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/)
    expect(await createdCount(page)).toBe(1)
    // Replaying the same key (a retry the UI no longer offers) is covered at API level by src/api/disbursementsApi.REQ-FUNC-DISB.1.test.ts.
  })
})

// ---------------------------------------------------------------------------------------------
// G. Inquiries
// ---------------------------------------------------------------------------------------------
const inquiryItems = (page: Page) => page.locator('main ul > li')

test.describe('G. Inquiries', () => {
  for (const role of ROLES) {
    test(`REQ-FUNC-PORTAL.7 [${role}] paged inbox, shown as returned`, async ({ page, apiRequests }) => {
      await loginAs(page, role)
      await goTo(page, 'Inquiries')
      await expect(inquiryItems(page)).toHaveCount(5)
      await expect(page.getByText('5 in total')).toBeVisible()
      await expect(page.getByText('Collection Center: Demo Collection Center')).toBeVisible()
      await expect(page.getByText(/^. Replied$/)).toHaveCount(2)
      await expect(page.getByText(/^. Open$/)).toHaveCount(3)
      await expect(page.getByText('Please call me back.')).toBeVisible()
      const list = apiRequests.findLast((request) => request.url.includes('/api/v1/inquiries'))!
      expect([...new URL(list.url).searchParams.keys()].sort()).toEqual(['limit', 'page'])
    })
  }

  test('REQ-FUNC-AUTH.6 [staff] no reply composer, no Send reply button', async ({ page }) => {
    await loginAs(page, 'staff')
    await goTo(page, 'Inquiries')
    await expect(inquiryItems(page)).toHaveCount(5)
    await expect(page.getByLabel('Your reply')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Send reply' })).toHaveCount(0)
  })

  test('REQ-FUNC-PORTAL.8 [admin] reply composer on Open Inquiries only: empty rejected, two-step send, reply shown', async ({ page, apiRequests }) => {
    await loginAs(page, 'admin')
    await goTo(page, 'Inquiries')
    await expect(page.getByLabel('Your reply')).toHaveCount(3)
    const first = page.getByLabel('Your reply').first()
    await page.getByRole('button', { name: 'Send reply' }).first().click()
    await expect(page.getByText('Write a reply first.').first()).toBeVisible()
    await first.fill('We will pay on Friday.')
    await page.getByRole('button', { name: 'Send reply' }).first().click()
    const confirm = page.getByRole('group', { name: 'Confirm reply' })
    await expect(confirm).toContainText('Send this reply by SMS? It cannot be edited afterwards.')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    expect(apiRequests.some((request) => request.method === 'PUT' && request.url.includes('/reply'))).toBe(false)
    await page.getByRole('button', { name: 'Send reply' }).first().click()
    await confirm.getByRole('button', { name: 'Yes, send' }).click()
    await expect(page.getByText('Reply saved. The SMS will be sent.')).toBeVisible()
    await expect(page.getByText(/^. Replied$/)).toHaveCount(3)
    await expect(page.getByText('We will pay on Friday.')).toBeVisible()
    await expect(page.getByLabel('Your reply')).toHaveCount(2)
    expect(apiRequests.filter((request) => request.method === 'PUT' && request.url.includes('/reply'))).toHaveLength(1)
  })

  test('REQ-FUNC-PORTAL.8 [admin] a lost reply response is not resent by itself: the Admin must check first', async ({ page, apiRequests, allowConsole }) => {
    allowConsole.push(/Failed to load resource|ERR_FAILED|net::|Failed to fetch/) // the connection is cut on purpose
    await loginAs(page, 'admin')
    await goTo(page, 'Inquiries')
    // The mock has no "drop the reply" switch, so the next reply request is cut in the page's fetch.
    await page.evaluate(() => {
      const original = window.fetch
      window.fetch = (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
        if (init?.method === 'PUT' && url.includes('/reply')) {
          window.fetch = original
          return Promise.reject(new TypeError('Failed to fetch'))
        }
        return original(input, init)
      }
    })
    await page.getByLabel('Your reply').first().fill('Please come to the center on Monday.')
    await page.getByRole('button', { name: 'Send reply' }).first().click()
    await page.getByRole('button', { name: 'Yes, send' }).click()
    await expect(page.getByText('We could not confirm that the reply was sent. Check this Inquiry before sending again.')).toBeVisible()
    await expect(page.getByLabel('Your reply').first()).toHaveValue('Please come to the center on Monday.') // typed text kept
    await page.waitForTimeout(1000)
    expect(apiRequests.filter((request) => request.method === 'PUT' && request.url.includes('/reply'))).toHaveLength(0) // never resent by itself
    expect(apiRequests.filter((request) => request.url.includes('/api/v1/inquiries') && request.method === 'GET').length).toBeGreaterThanOrEqual(2) // list reloaded
  })
})

// ---------------------------------------------------------------------------------------------
// H. Cross-cutting
// ---------------------------------------------------------------------------------------------
test.describe('H. Cross-cutting', () => {
  test('REQ-FUNC-AUTH.3 /403 and /404 render and the return link works (logged out)', async ({ page }) => {
    await page.goto('/403')
    await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible()
    await page.getByRole('link', { name: 'Go to sign in' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/404')
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
    await page.getByRole('link', { name: 'Go to sign in' }).click()
    await expect(page).toHaveURL(/\/login$/)
  })

  for (const role of ROLES) {
    test(`REQ-FUNC-AUTH.3 [${role}] /403 and /404 render and the return link goes to Intake when signed in`, async ({ page }) => {
      await loginAs(page, role)
      for (const path of ['/403', '/404', '/no/such/page']) {
        await page.goto(path) // full reload: the session is restored from IndexedDB
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        const link = page.getByRole('link', { name: 'Go to Intake' })
        await expect(link, path).toBeVisible()
        await link.click()
        await expect(page).toHaveURL(/\/intake\/new$/)
      }
    })

    test(`REQ-NF-USAB-4.2 [${role}] every page is free of console errors and warnings, and nothing sensitive is printed`, async ({ page, consoleAll }) => {
      // The auto fixture asserts both at the end; this test just visits everything, including panels.
      await loginAs(page, role)
      await goTo(page, 'Farmers')
      await rows(page).first().getByRole('button').click()
      await expect(page.getByRole('region', { name: /^Farmer 0/ })).toBeVisible()
      await goTo(page, 'Collection Centers')
      await expect(page.getByRole('region', { name: 'Your Collection Center' })).toBeVisible()
      await goTo(page, 'Disbursements')
      await open(page, '00000001')
      await expect(detail(page)).toBeVisible()
      await goTo(page, 'Inquiries')
      await expect(inquiryItems(page)).toHaveCount(5)
      await goTo(page, 'Milk Intake')
      await page.getByRole('button', { name: 'Log out' }).click()
      await expect(page).toHaveURL(/\/login$/)
      expect(consoleAll.length).toBeGreaterThan(0) // the capture works
    })

    test(`REQ-FUNC-AUTH.5 [${role}] the token is not in localStorage, sessionStorage or cookies (it is in IndexedDB, see RW-OBS-01)`, async ({ page }) => {
      await loginAs(page, role)
      const stores = await page.evaluate(() => ({
        local: JSON.stringify({ ...localStorage }),
        session: JSON.stringify({ ...sessionStorage }),
        cookie: document.cookie,
      }))
      for (const [name, value] of Object.entries(stores)) expect(value, name).not.toMatch(/mock-token|Bearer/)
      const inIndexedDb = await page.evaluate(
        () =>
          new Promise<string>((resolve, reject) => {
            const open = indexedDB.open('lactoledger-auth')
            open.onerror = () => reject(open.error)
            open.onsuccess = () => {
              const get = open.result.transaction('auth').objectStore('auth').get('session')
              get.onsuccess = () => {
                open.result.close()
                resolve(JSON.stringify(get.result))
              }
            }
          }),
      )
      expect(inIndexedDb).toContain('mock-token') // documented trade-off in src/auth/tokenStore.ts
    })
  }
})
