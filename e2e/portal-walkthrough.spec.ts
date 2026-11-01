// Project `portal`: the Farmer Portal in real Chromium against the MSW mocks, with the browser time zone fixed to
// Asia/Colombo (UTC+05:30). The backend cannot log a Farmer in yet (TBD-20): this tests the CLIENT, not the API.
// The portal session is in memory (decision D1): sign in once per test and move with the nav links.
// Report: docs/test-reports/portal-walkthrough.md.
import type { Page } from '@playwright/test'
import {
  HTTP_4XX,
  PORTAL_ACCOUNTS,
  callsTo,
  expect,
  expectNoOwnerIds,
  goToPortal,
  mainNav,
  portalLogin,
  portalNav,
  pushRoute,
  setOffline,
  test,
} from './portal.helpers'
import { loginAs } from './roles.helpers'

const SHORT_SESSION = 'http://localhost:5175' // mock session of 10 seconds (see playwright.config.ts)
const LOGIN_PATH = '/api/v1/auth/portal/login'
const INQUIRIES_PATH = '/api/v1/inquiries'
const COMBINED_401 = /contact your Collection Center/
const { farmer1, farmer2, farmer3 } = PORTAL_ACCOUNTS

async function signInFailureText(page: Page, mobile: string, password: string): Promise<string> {
  await page.goto('/portal/login')
  await page.getByLabel('Mobile number').fill(mobile)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  const message = page.getByText(COMBINED_401)
  await expect(message).toBeVisible()
  return (await message.textContent()) ?? ''
}

/** Everything the page could have kept: web storage, cookies and every IndexedDB record, as one string. */
async function everythingStored(page: Page): Promise<string> {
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

// ---------------------------------------------------------------------------------------------
// A. Login and session
// ---------------------------------------------------------------------------------------------
test.describe('A. Login and session', () => {
  test('REQ-FUNC-AUTH.2 / REQ-FUNC-PORTAL.1 [farmer 1] valid login lands on the dashboard inside the Farmer Portal shell', async ({ page }) => {
    await portalLogin(page, farmer1.mobile)
    await expect(page).toHaveURL(/\/portal\/dashboard$/)
    await expect(page.getByText('Farmer Portal', { exact: true })).toBeVisible()
    await expect(portalNav(page).getByRole('link')).toHaveText(['Dashboard', 'Receipts', 'Inquiries'])
    await expect(page.getByRole('link', { name: /Profile/ })).toHaveCount(0)
  })

  test('REQ-FUNC-AUTH.2 [farmer 3, farmer 1 wrong password] both failures show the SAME combined message, no 401, no server text', async ({ page, allowConsole }) => {
    allowConsole.push(HTTP_4XX) // the 401s are provoked on purpose
    const featurePhone = await signInFailureText(page, farmer3.mobile, farmer3.password)
    const wrongPassword = await signInFailureText(page, farmer1.mobile, 'not-the-password')
    expect(featurePhone).toBe(wrongPassword)
    const body = (await page.locator('body').textContent()) ?? ''
    expect(body).not.toContain('401')
    expect(body).not.toContain('Invalid mobile number or password')
    await expect(page).toHaveURL(/\/portal\/login$/)
  })

  test('REQ-NF-USAB-4.2 [farmer 1] empty submit and a number with a space show inline errors and make no login request', async ({ page, apiRequests }) => {
    await page.goto('/portal/login')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Enter your mobile number.')).toBeVisible()
    await expect(page.getByText('Enter your password.')).toBeVisible()
    await expect(page.getByLabel('Mobile number')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Password')).toHaveAttribute('aria-invalid', 'true')
    await page.getByLabel('Mobile number').fill('077 100 0001')
    await page.getByLabel('Password').fill('x')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Enter the number without spaces.')).toBeVisible()
    expect(callsTo(apiRequests, 'POST', LOGIN_PATH)).toHaveLength(0)
    await expect(page).toHaveURL(/\/portal\/login$/)
  })

  test('REQ-FUNC-AUTH.2 [farmer 1] the login request body has exactly mobileNumber and password', async ({ page, apiRequests }) => {
    await portalLogin(page, farmer1.mobile)
    const posts = callsTo(apiRequests, 'POST', LOGIN_PATH)
    expect(posts).toHaveLength(1)
    expect(Object.keys(JSON.parse(posts[0].body ?? '{}')).sort()).toEqual(['mobileNumber', 'password'])
    expect(posts[0].url).not.toContain(farmer1.mobile)
  })

  for (const path of ['/portal/dashboard', '/portal/receipts', '/portal/inquiries']) {
    test(`REQ-FUNC-PORTAL.1 [logged out] ${path} goes to /portal/login`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(/\/portal\/login$/)
      await expect(page.getByLabel('Mobile number')).toBeVisible()
    })
  }

  test('REQ-FUNC-AUTH.2 [farmer 1] a reload signs out, and nothing is kept in any storage (D1)', async ({ page }) => {
    await portalLogin(page, farmer1.mobile)
    expect(await everythingStored(page)).not.toContain('mock-farmer-token')
    await page.reload()
    await expect(page).toHaveURL(/\/portal\/login$/)
    await expect(page.getByLabel('Mobile number')).toBeVisible()
    expect(await everythingStored(page)).not.toContain('mock-farmer-token')
  })

  test('REQ-FUNC-PORTAL.1 [farmer 1] Sign out goes to /portal/login and the guard works again', async ({ page }) => {
    await portalLogin(page, farmer1.mobile)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/portal\/login$/)
    await pushRoute(page, '/portal/dashboard')
    await expect(page).toHaveURL(/\/portal\/login$/)
    await expect(page.getByLabel('Mobile number')).toBeVisible()
  })

  test('REQ-FUNC-PORTAL.10 [farmer 1] a Staff path pushed through the router lands on the Staff login, never a Staff screen', async ({ page }) => {
    await portalLogin(page, farmer1.mobile)
    await pushRoute(page, '/farmers')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Staff/Admin Login' })).toBeVisible()
  })

  test('REQ-FUNC-PORTAL.10 [admin session] a Staff session does not open a portal route', async ({ page }) => {
    await loginAs(page, 'admin')
    await pushRoute(page, '/portal/receipts')
    await expect(page).toHaveURL(/\/portal\/login$/)
  })

  test('REQ-FUNC-AUTH.2 [farmer 1] session expiry (10 s mock session) ends on /portal/login with the notice', async ({ page }) => {
    await portalLogin(page, farmer1.mobile, SHORT_SESSION)
    await expect(page).toHaveURL(/\/portal\/login$/, { timeout: 20_000 })
    await expect(page.getByText('Your session has ended. Please sign in again.')).toBeVisible()
  })
})

// ---------------------------------------------------------------------------------------------
// B. Dashboard
// ---------------------------------------------------------------------------------------------
test.describe('B. Dashboard', () => {
  test('REQ-FUNC-PORTAL.4 / .5 [farmer 1] three charts with two-decimal tables, a gap month, no balance, no query string', async ({ page, apiRequests }) => {
    await portalLogin(page, farmer1.mobile)
    const volume = page.getByRole('figure', { name: 'Volume of milk delivered (litres)' })
    const quality = page.getByRole('figure', { name: 'Fat % and SNF % (monthly average)' })
    const earnings = page.getByRole('figure', { name: 'Earned and paid per month' })
    for (const figure of [volume, quality, earnings]) {
      await expect(figure).toBeVisible()
      await figure.getByText('Show the numbers').click()
    }
    await expect(page.getByRole('figure')).toHaveCount(3)
    await expect(volume.locator('table')).toContainText('Oct 2026')
    await expect(volume.locator('table')).toContainText('1250.00')
    await expect(volume.locator('table')).toContainText('412.50')
    await expect(quality.locator('table')).toContainText('4.00')
    await expect(quality.locator('table')).toContainText('No delivery')
    await expect(earnings.locator('table')).toContainText('2000.50')
    await expect(earnings.locator('table')).toContainText('22787.50')
    await expect(page.locator('body')).not.toContainText(/balance/i)
    const calls = callsTo(apiRequests, 'GET', '/api/v1/portal/dashboard')
    // The dev build runs React StrictMode, which mounts effects twice: the first GET is aborted, so one or two calls.
    expect(calls.length).toBeGreaterThanOrEqual(1)
    for (const call of calls) expect(new URL(call.url).search).toBe('')
  })

  test('REQ-FUNC-PORTAL.4 [farmer 2] the single empty card and no chart', async ({ page }) => {
    await portalLogin(page, farmer2.mobile)
    await expect(page.getByText(/No deliveries yet\. Your trends will appear here/)).toBeVisible()
    await expect(page.getByRole('figure')).toHaveCount(0)
  })
})

// ---------------------------------------------------------------------------------------------
// C. Receipts
// ---------------------------------------------------------------------------------------------
test.describe('C. Receipts', () => {
  test('REQ-FUNC-PORTAL.2 / REQ-NF-PERF-1.4 [farmer 1] first page, LR label, two decimals, paging, read-only', async ({ page, apiRequests }) => {
    await portalLogin(page, farmer1.mobile)
    await goToPortal(page, 'Receipts')
    await expect(page.getByRole('heading', { name: 'Your receipts' })).toBeVisible()
    const rows = page.locator('main li')
    await expect(rows).toHaveCount(20)
    await expect(rows.first()).toContainText('LR')
    await expect(rows.first()).not.toContainText('CLR')
    for (const value of ['12.50', '28.50', '4.20', '8.50', '12345.50']) await expect(rows.first()).toContainText(value)
    const body = (await page.locator('body').textContent()) ?? ''
    expect(body).not.toContain(farmer1.mobile)
    expect(body).not.toContain('mock-intake')
    expect(await page.locator('main button').allTextContents()).toEqual(['Previous', 'Next'])
    await expect(page.locator('main a')).toHaveCount(0)

    await page.getByRole('button', { name: 'Next' }).click()
    await expect(page.getByText('Page 2 of 3')).toBeVisible()
    const urls = callsTo(apiRequests, 'GET', '/api/v1/portal/receipts').map((call) => new URL(call.url))
    // StrictMode (dev) can repeat a GET whose first copy is aborted: judge every call, and the last one for the page.
    for (const url of urls) expect([...url.searchParams.keys()].sort()).toEqual(['limit', 'page'])
    expect(urls[urls.length - 1].searchParams.get('page')).toBe('2')
    expect(urls.some((url) => url.searchParams.get('page') === '1')).toBe(true)
  })

  test('REQ-FUNC-PORTAL.2 [farmer 1] zone-less and Z timestamps are read as UTC and shown in Asia/Colombo', async ({ page }) => {
    await portalLogin(page, farmer1.mobile)
    await goToPortal(page, 'Receipts')
    const rows = page.locator('main li')
    await expect(rows).toHaveCount(20)
    // Newest seeded receipt: "2026-07-28T06:52:12" (no zone) = 12:22 in Colombo. Raw UTC 06:52 must NOT show.
    await expect(rows.nth(0).locator('time')).toHaveText('28 Jul 2026, 12:22')
    await expect(rows.nth(0).locator('time')).toHaveAttribute('datetime', '2026-07-28T06:52:12Z')
    await expect(rows.nth(0)).not.toContainText('06:52')
    // Fourth seeded receipt carries a "Z": "2026-07-27T06:52:12Z" = 12:22 in Colombo.
    await expect(rows.nth(3).locator('time')).toHaveText('27 Jul 2026, 12:22')
    await expect(rows.nth(3)).not.toContainText('06:52')
  })

  test('REQ-FUNC-PORTAL.2 [farmer 2] the empty message', async ({ page }) => {
    await portalLogin(page, farmer2.mobile)
    await goToPortal(page, 'Receipts')
    await expect(page.getByText(/You have no receipts yet\./)).toBeVisible()
    await expect(page.locator('main li')).toHaveCount(0)
  })
})

// ---------------------------------------------------------------------------------------------
// D. Inquiries
// ---------------------------------------------------------------------------------------------
const sendBox = (page: Page) => page.getByLabel('Your question or problem')
const sendButton = (page: Page) => page.getByRole('button', { name: 'Send Inquiry' })
const posts = (apiRequests: Parameters<typeof callsTo>[0]) => callsTo(apiRequests, 'POST', INQUIRIES_PATH)

async function openInquiries(page: Page, mobile: string = farmer1.mobile): Promise<void> {
  await portalLogin(page, mobile)
  await goToPortal(page, 'Inquiries')
  await expect(sendBox(page)).toBeVisible()
}

test.describe('D. Inquiries', () => {
  test('REQ-FUNC-PORTAL.6 [farmer 1] the form has one textbox and no way to choose a Collection Center', async ({ page }) => {
    await openInquiries(page)
    const form = page.getByRole('region', { name: 'Send an Inquiry' })
    await expect(form.getByRole('textbox')).toHaveCount(1)
    for (const role of ['combobox', 'listbox', 'radio', 'checkbox'] as const) await expect(form.getByRole(role)).toHaveCount(0)
    await expect(form.locator('select')).toHaveCount(0)
    await expect(form.getByText('Your Inquiry goes to your own Collection Center automatically.')).toBeVisible()
  })

  test('REQ-FUNC-PORTAL.6 [farmer 1] sending posts exactly { inquiryText } and the new Inquiry appears first as waiting', async ({ page, apiRequests }) => {
    await openInquiries(page)
    await sendBox(page).fill('Please call me back')
    await sendButton(page).click()
    await expect(page.getByText(/Your Inquiry was sent to your Collection Center/)).toBeVisible()
    expect(posts(apiRequests).map((call) => call.body)).toEqual(['{"inquiryText":"Please call me back"}'])
    await expect(sendBox(page)).toHaveValue('')
    const first = page.locator('main li').first()
    await expect(first).toContainText('Please call me back')
    await expect(first).toContainText('Waiting for a reply')
  })

  test('TBD-36 item 5 [farmer 1] a double click on Send Inquiry makes exactly ONE POST', async ({ page, apiRequests }) => {
    await openInquiries(page)
    await sendBox(page).fill('Only once please')
    await sendButton(page).dblclick()
    await expect(page.getByText(/Your Inquiry was sent/)).toBeVisible()
    expect(posts(apiRequests)).toHaveLength(1)
  })

  test('REQ-NF-USAB-4.2 [farmer 1] blank, whitespace-only and 1001 characters show inline errors and send nothing; 1000 is sent', async ({ page, apiRequests }) => {
    await openInquiries(page)
    await sendButton(page).click()
    await expect(page.getByText('Write your question first.')).toBeVisible()
    await expect(sendBox(page)).toHaveAttribute('aria-invalid', 'true')
    await sendBox(page).fill('   \n  ')
    await sendButton(page).click()
    await expect(page.getByText('Write your question first.')).toBeVisible()
    await sendBox(page).fill('a'.repeat(1001))
    await sendButton(page).click()
    await expect(page.getByText('Please keep your Inquiry to 1000 characters or fewer.')).toBeVisible()
    expect(posts(apiRequests)).toHaveLength(0)
    await sendBox(page).fill('a'.repeat(1000))
    await sendButton(page).click()
    await expect(page.getByText(/Your Inquiry was sent/)).toBeVisible()
    expect(posts(apiRequests)).toHaveLength(1)
  })

  test('TBD-36 [farmer 1] a lost response keeps the text, asks the Farmer to check the list, and never resends by itself', async ({ page, apiRequests, allowConsole }) => {
    allowConsole.push(/Failed to load resource|ERR_FAILED|net::|Failed to fetch/) // the connection is cut on purpose
    await openInquiries(page)
    await page.evaluate(async () => {
      const path = '/src/mocks/mockDb.ts' // a variable: the module only exists inside the dev server
      const { db } = (await import(/* @vite-ignore */ path)) as { db: { dropNextResponse: boolean } }
      db.dropNextResponse = true
    })
    await sendBox(page).fill('Did this arrive?')
    await sendButton(page).click()
    await expect(page.getByText(/We could not confirm that your Inquiry was sent/)).toBeVisible()
    await expect(sendBox(page)).toHaveValue('Did this arrive?')
    await expect(page.locator('main li').first()).toContainText('Did this arrive?') // the list reloaded: it WAS saved
    await page.waitForTimeout(1000)
    expect(posts(apiRequests)).toHaveLength(1)
  })

  test('REQ-FUNC-PORTAL.9 / .10 [farmer 1] the reply and its time sit next to the original; no ids, no status words', async ({ page }) => {
    await openInquiries(page)
    const replied = page.locator('main li').filter({ hasText: 'Please check my receipt from 20 July.' })
    await expect(replied).toContainText('Replied')
    await expect(replied).toContainText('Sent 21 Jul 2026, 13:30') // 08:00 UTC
    await expect(replied).toContainText('Reply received 22 Jul 2026, 16:00') // 10:30Z
    const reply = replied.locator('p.whitespace-pre-line').nth(1)
    expect(await reply.textContent()).toBe('We checked it.\nThe receipt is correct.')
    const open = page.locator('main li').filter({ hasText: 'Why was my balance lower last week?' })
    await expect(open).toContainText('Waiting for a reply')
    await expect(open).not.toContainText('Reply received')
    const body = (await page.locator('body').textContent()) ?? ''
    for (const hidden of ['mock-portal-farmer', 'mock-center-1', 'mock-portal-inquiry']) expect(body).not.toContain(hidden)
    expect(body).not.toMatch(/\bOPEN\b|\bREPLIED\b/)
  })

  test('REQ-FUNC-PORTAL.10 [farmer 2] sees none of farmer 1\'s Inquiries', async ({ page }) => {
    await openInquiries(page, farmer2.mobile)
    await expect(page.getByText('You have not sent any Inquiries yet.')).toBeVisible()
    await expect(page.getByText('Please check my receipt from 20 July.')).toHaveCount(0)
  })

  test('REQ-NF-RELY-5.1 [farmer 1] offline disables Send Inquiry, shows the notice and keeps the list; online again it works', async ({ page }) => {
    await openInquiries(page)
    await expect(page.locator('main li')).toHaveCount(2)
    await setOffline(page, true)
    await expect(sendButton(page)).toBeDisabled()
    await expect(page.getByText(/You are offline/)).toBeVisible()
    await expect(page.locator('main li')).toHaveCount(2)
    await setOffline(page, false)
    await expect(sendButton(page)).toBeEnabled()
    await sendBox(page).fill('Back online')
    await sendButton(page).click()
    await expect(page.getByText(/Your Inquiry was sent/)).toBeVisible()
  })
})

// ---------------------------------------------------------------------------------------------
// E. Shell and note
// ---------------------------------------------------------------------------------------------
test.describe('E. Shell and the no-install note', () => {
  test('REQ-NF-USAB-4.4 [farmer 1] the note shows, OK hides it, an install offer changes nothing', async ({ page }) => {
    await portalLogin(page, farmer1.mobile)
    const note = page.getByText('You do not need to install an app.')
    await expect(note).toBeVisible()
    await page.evaluate(() => {
      const offer = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void> }
      offer.prompt = () => Promise.resolve()
      window.dispatchEvent(offer)
    })
    await expect(page.getByRole('button', { name: /install/i })).toHaveCount(0)
    await expect(note).toBeVisible()
    await page.getByRole('button', { name: 'OK' }).click()
    await expect(note).toHaveCount(0)
  })

  test('REQ-NF-USAB-4.4 [admin] the note is not shown on the Staff Milk Intake page', async ({ page }) => {
    await loginAs(page, 'admin')
    await expect(page.getByText('You do not need to install an app.')).toHaveCount(0)
  })

  test('REQ-NF-USAB-4.1 [farmer 1] shell layout at 360, 768 and 1280 and the Online/Offline chip', async ({ page }) => {
    await portalLogin(page, farmer1.mobile)
    for (const [width, height] of [
      [360, 640],
      [768, 1024],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height })
      const nav = mainNav(page)
      await expect(nav.getByRole('link')).toHaveCount(3)
      const box = (await nav.boundingBox())!
      if (width < 768) {
        expect(Math.round(box.y + box.height), `bottom nav at ${width}px`).toBe(height)
        expect(Math.round(box.width)).toBe(width)
      } else {
        expect(box.x, `sidebar at ${width}px`).toBeLessThan(5)
        expect(box.width).toBeLessThan(width / 2)
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `horizontal scroll at ${width}px`).toBeLessThanOrEqual(0)
    }
    await setOffline(page, true)
    await setOffline(page, false)
  })
})

// ---------------------------------------------------------------------------------------------
// F. Cross-cutting
// ---------------------------------------------------------------------------------------------
test.describe('F. Cross-cutting', () => {
  test('REQ-FUNC-PORTAL.10 [farmer 1] a tour never sends an id, and every portal request carries the portal token', async ({ page, apiRequests }) => {
    await portalLogin(page, farmer1.mobile)
    await expect(page.getByRole('figure')).toHaveCount(3)
    await goToPortal(page, 'Receipts')
    await expect(page.locator('main li')).toHaveCount(20)
    await goToPortal(page, 'Inquiries')
    await expect(page.locator('main li')).toHaveCount(2)
    await sendBox(page).fill('One more question')
    await sendButton(page).click()
    await expect(page.getByText(/Your Inquiry was sent/)).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/portal\/login$/)

    expectNoOwnerIds(apiRequests)
    const portalCalls = apiRequests.filter((call) => {
      const path = new URL(call.url).pathname
      return path.startsWith('/api/v1/portal/') || (call.method === 'POST' && path === INQUIRIES_PATH)
    })
    expect(portalCalls.length).toBeGreaterThanOrEqual(5)
    for (const call of portalCalls) {
      expect(call.authorization === 'Bearer mock-farmer-token-1', `${call.method} ${new URL(call.url).pathname} has the portal token`).toBe(true)
    }
    // The login itself carries no token.
    for (const call of callsTo(apiRequests, 'POST', LOGIN_PATH)) expect(call.authorization).toBeNull()
  })
})
