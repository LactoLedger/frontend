// Project `aggregator`: Aggregator Management in real Chromium against the MSW mocks, with the browser time zone
// fixed to Asia/Colombo (UTC+05:30). No Aggregator can be provisioned on the real backend yet (TBD-18): this tests
// the CLIENT, not the API. The session is in memory: sign in once per test and move with the page controls.
// Report: docs/test-reports/aggregator-walkthrough.md. Paging is NOT tested here (the smallest page size is 20 and
// the mock has 6 Centers): paging stays in the Vitest integration tests.
import type { Page } from '@playwright/test'
import {
  ALLOWED_CONTROL_NAMES,
  ALLOWED_QUERY_KEYS,
  API_PATHS,
  INTERACTIVE_SELECTOR,
  TABBABLE_SELECTOR,
  WRITE_VERBS,
} from '../src/test/readOnlyGuard'
import {
  AGGREGATOR,
  AGGREGATOR_TOKEN,
  HTTP_4XX,
  LOGIN_PATH,
  aggregateCalls,
  aggregatorLogin,
  callsTo,
  everythingStored,
  expect,
  failFetch,
  pushRoute,
  setOffline,
  test,
} from './aggregator.helpers'
import { loginAs } from './roles.helpers'

const SHORT_SESSION = 'http://localhost:5175' // mock session of 10 seconds (see playwright.config.ts)
const GENERIC_401 = /We could not sign you in/

async function failedSignIn(page: Page, username: string, password: string): Promise<string> {
  await page.goto('/aggregator/login')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  const message = page.getByText(GENERIC_401)
  await expect(message).toBeVisible()
  return (await message.textContent()) ?? ''
}

const kpi = (page: Page, label: string) => page.locator('dl > div').filter({ hasText: label })
const rowOf = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })

// ---------------------------------------------------------------------------------------------
// A. Login and session
// ---------------------------------------------------------------------------------------------
test.describe('A. Login and session', () => {
  test('REQ-FUNC-AUTH.4 valid login lands on the dashboard inside the Aggregator shell, with exactly one header button', async ({ page }) => {
    await aggregatorLogin(page)
    await expect(page).toHaveURL(/\/aggregator\/dashboard$/)
    const header = page.getByRole('banner')
    await expect(header.getByText('Aggregator Management')).toBeVisible()
    await expect(header.getByRole('button')).toHaveCount(1)
    await expect(header.getByRole('button', { name: 'Sign out' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    await expect(page.getByRole('link')).toHaveCount(0)
  })

  test('REQ-FUNC-AUTH.4 the login request body has exactly username and password', async ({ page, apiRequests }) => {
    await aggregatorLogin(page)
    const posts = callsTo(apiRequests, 'POST', LOGIN_PATH)
    expect(posts).toHaveLength(1)
    expect(Object.keys(JSON.parse(posts[0].body ?? '{}')).sort()).toEqual(['password', 'username'])
    expect(posts[0].url).not.toContain(AGGREGATOR.username)
  })

  test('REQ-FUNC-AUTH.4 a wrong password and a wrong username show the SAME generic message, no 401, no server text', async ({ page, allowConsole }) => {
    allowConsole.push(HTTP_4XX) // the 401s are provoked on purpose
    const wrongPassword = await failedSignIn(page, AGGREGATOR.username, 'not-the-password')
    const wrongUser = await failedSignIn(page, 'someone-else', AGGREGATOR.password)
    expect(wrongUser).toBe(wrongPassword)
    const body = (await page.locator('body').textContent()) ?? ''
    expect(body).not.toContain('401')
    expect(body).not.toContain('Invalid credentials')
    await expect(page).toHaveURL(/\/aggregator\/login$/)
  })

  test('REQ-NF-USAB-4.2 an empty submit shows inline errors and sends NO request', async ({ page, apiRequests }) => {
    await page.goto('/aggregator/login')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Enter a username of 1 to 50 characters with no spaces.')).toBeVisible()
    await expect(page.getByText('Enter your password.')).toBeVisible()
    await expect(page.getByLabel('Username')).toHaveAttribute('aria-invalid', 'true')
    expect(callsTo(apiRequests, 'POST', LOGIN_PATH)).toHaveLength(0)
    expect(aggregateCalls(apiRequests)).toHaveLength(0)
  })

  test('REQ-FUNC-AUTH.4 [logged out] /aggregator/dashboard goes to /aggregator/login', async ({ page }) => {
    await page.goto('/aggregator/dashboard')
    await expect(page).toHaveURL(/\/aggregator\/login$/)
    await expect(page.getByLabel('Username')).toBeVisible()
  })

  test('REQ-FUNC-AUTH.4 a reload signs out, and the token is in NO storage, cookie or IndexedDB store', async ({ page }) => {
    await aggregatorLogin(page)
    expect(await everythingStored(page)).not.toContain(AGGREGATOR_TOKEN)
    await page.reload()
    await expect(page).toHaveURL(/\/aggregator\/login$/)
    await expect(page.getByLabel('Username')).toBeVisible()
    expect(await everythingStored(page)).not.toContain(AGGREGATOR_TOKEN)
  })

  test('REQ-FUNC-AUTH.4 Sign out returns to /aggregator/login and the guard works again', async ({ page }) => {
    await aggregatorLogin(page)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/aggregator\/login$/)
    await expect(page.getByText(/Your session has ended/)).toHaveCount(0)
    await pushRoute(page, '/aggregator/dashboard')
    await expect(page).toHaveURL(/\/aggregator\/login$/)
    await expect(page.getByLabel('Username')).toBeVisible()
  })

  test('REQ-FUNC-AUTH.4 a Staff session cannot open the Aggregator dashboard', async ({ page }) => {
    await loginAs(page, 'admin')
    await pushRoute(page, '/aggregator/dashboard')
    await expect(page).toHaveURL(/\/aggregator\/login$/)
    await expect(page.getByRole('table')).toHaveCount(0)
  })

  test('REQ-FUNC-AUTH.4 an Aggregator session pushed to a Staff or portal path never shows a Staff or Farmer screen', async ({ page }) => {
    await aggregatorLogin(page)
    await pushRoute(page, '/farmers')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Staff/Admin Login' })).toBeVisible()
  })

  test('REQ-FUNC-AUTH.4 an Aggregator session pushed to /portal/dashboard lands on the portal login', async ({ page }) => {
    await aggregatorLogin(page)
    await pushRoute(page, '/portal/dashboard')
    await expect(page).toHaveURL(/\/portal\/login$/)
    await expect(page.getByLabel('Mobile number')).toBeVisible()
  })

  test('REQ-FUNC-AUTH.4 session expiry (10 s mock session) ends on /aggregator/login with the notice', async ({ page }) => {
    await aggregatorLogin(page, SHORT_SESSION)
    await expect(page).toHaveURL(/\/aggregator\/login$/, { timeout: 20_000 })
    await expect(page.getByText('Your session has ended. Please sign in again.')).toBeVisible()
  })
})

// ---------------------------------------------------------------------------------------------
// B. Dashboard
// ---------------------------------------------------------------------------------------------
test.describe('B. Dashboard', () => {
  test('REQ-FUNC-AUTH.4 KPI cards show padded two-decimal values, never abbreviated, with no currency symbol', async ({ page }) => {
    await aggregatorLogin(page)
    await expect(kpi(page, 'Total volume (litres)')).toContainText('4461.50')
    await expect(kpi(page, 'Average Fat% / SNF%')).toContainText('Fat 4.12')
    await expect(kpi(page, 'Average Fat% / SNF%')).toContainText('SNF 8.44')
    await expect(kpi(page, 'Payout earned')).toContainText('223075.00')
    await expect(kpi(page, 'Disbursed')).toContainText('140500.00')
    await expect(kpi(page, 'Disbursed')).toContainText('Reversed: 1750.50')
    const main = (await page.getByRole('main').textContent()) ?? ''
    expect(main).not.toMatch(/\d[KM]\b|LKR|Rs\.?|\$/)
    expect(main).not.toContain('4.46K')
  })

  test('REQ-FUNC-AUTH.4 rows are in name-then-id order, both "Kandy Hills" rows are present, the quiet Center shows 0.00 and an en dash', async ({ page }) => {
    await aggregatorLogin(page)
    const names = await page.getByRole('rowheader').allTextContents()
    expect(names).toEqual([
      'Ambewela Collection Center',
      'Kandy Hills',
      'Kandy Hills',
      'Matale Dairy Point',
      'Nuwara Eliya Chilling Center',
      'Quiet Valley Center',
    ])
    await expect(page.getByRole('table').getByText('6 Collection Centers')).toBeVisible()
    const kandy = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Kandy Hills', exact: true }) })
    await expect(kandy.nth(0)).toContainText('980.25')
    await expect(kandy.nth(1)).toContainText('300.00')
    const quiet = rowOf(page, 'Quiet Valley Center')
    await expect(quiet.getByRole('cell').nth(1)).toHaveText('0.00')
    await expect(quiet.getByRole('cell').nth(2)).toContainText('–')
    await expect(quiet.getByRole('cell').nth(2)).toContainText('No Intakes in this period')
  })

  test('REQ-FUNC-AUTH.4 the subtitle and the footnote are present, and no collectionCenterId is in the DOM', async ({ page }) => {
    await aggregatorLogin(page)
    await expect(page.getByText(/Read-only, aggregate metrics across all Collection Centers/)).toBeVisible()
    await expect(page.getByText('No per-Farmer record is available on this dashboard by design. Figures are totals per Collection Center.')).toBeVisible()
    const html = await page.content()
    expect(html).not.toMatch(/mock-agg-center|collectionCenterId/i)
  })
})

// ---------------------------------------------------------------------------------------------
// C. Period and time zone
// ---------------------------------------------------------------------------------------------
test.describe('C. Period and time zone', () => {
  // 2026-11-01 01:00 in Colombo is still 2026-10-31 in UTC: a missing UTC conversion would show November.
  const NOW = Date.parse('2026-11-01T01:00:00+05:30')
  const utc = (offsetMonths: number, day: number) => {
    const base = new Date(NOW)
    return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offsetMonths, day)).toISOString().slice(0, 10)
  }

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(NOW)
  })

  test('REQ-FUNC-AUTH.4 [01:00 Colombo, 31 Oct UTC] "This month" sends NO from/to and shows the UTC month', async ({ page, apiRequests }) => {
    await aggregatorLogin(page)
    // The dev server runs React StrictMode, which mounts effects twice: the first load can appear twice (the first
    // set aborted). Every request must be period-less, and all three endpoints must have been asked.
    const first = aggregateCalls(apiRequests)
    expect([...new Set(first.map((r) => new URL(r.url).pathname))].sort()).toEqual([...API_PATHS].sort())
    for (const request of first) {
      const url = new URL(request.url)
      expect(url.searchParams.has('from')).toBe(false)
      expect(url.searchParams.has('to')).toBe(false)
    }
    await expect(page.getByText('1 Oct 2026 to 31 Oct 2026 (UTC days)')).toBeVisible()
  })

  test('REQ-FUNC-AUTH.4 "Last month" requests exactly from/to on all three endpoints with the SAME page and limit, and the figures change', async ({ page, apiRequests }) => {
    await aggregatorLogin(page)
    const before = aggregateCalls(apiRequests).length
    await page.getByLabel('Period').selectOption({ label: 'Last month' })
    await expect(page.getByText('1 Sep 2026 to 30 Sep 2026 (UTC days)')).toBeVisible()
    await expect(kpi(page, 'Total volume (litres)')).toContainText('4071.00')
    const added = aggregateCalls(apiRequests).slice(before)
    expect(added).toHaveLength(3)
    expect(added.map((r) => new URL(r.url).pathname).sort()).toEqual([...API_PATHS].sort())
    for (const request of added) {
      const url = new URL(request.url)
      expect([...url.searchParams.keys()].sort()).toEqual(['from', 'limit', 'page', 'to'])
      expect(url.searchParams.get('from')).toBe(utc(-1, 1)) // 2026-09-01
      expect(url.searchParams.get('to')).toBe(utc(0, 0)) // last day of September
      expect(url.searchParams.get('page')).toBe('1')
      expect(url.searchParams.get('limit')).toBe('20')
    }
    expect(new Set(added.map((r) => new URL(r.url).search)).size).toBe(1)
  })

  test('REQ-FUNC-AUTH.4 "Last 3 months (including this month)" requests 1 Aug to 31 Oct (UTC)', async ({ page, apiRequests }) => {
    await aggregatorLogin(page)
    const before = aggregateCalls(apiRequests).length
    await page.getByLabel('Period').selectOption({ label: 'Last 3 months (including this month)' })
    await expect(page.getByText('1 Aug 2026 to 31 Oct 2026 (UTC days)')).toBeVisible()
    const added = aggregateCalls(apiRequests).slice(before)
    expect(added).toHaveLength(3)
    for (const request of added) {
      const url = new URL(request.url)
      expect(url.searchParams.get('from')).toBe(utc(-2, 1)) // 2026-08-01
      expect(url.searchParams.get('to')).toBe(utc(1, 0)) // 2026-10-31
    }
  })

  test('REQ-FUNC-AUTH.4 changing the period shows the loading status while the new figures load', async ({ page }) => {
    await aggregatorLogin(page)
    await page.evaluate(() => {
      // Slow the mock down just enough to observe the status: delay the next fetches by 400 ms.
      const original = window.fetch
      window.fetch = (...args) => new Promise((resolve) => setTimeout(() => resolve(original(...args)), 400))
    })
    await page.getByLabel('Period').selectOption({ label: 'Last month' })
    await expect(page.getByRole('status').filter({ hasText: 'Loading the network overview' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Loading the network overview' })).toHaveCount(0)
    await expect(kpi(page, 'Total volume (litres)')).toContainText('4071.00')
  })
})

// ---------------------------------------------------------------------------------------------
// D. Read-only guard in a real layout engine
// ---------------------------------------------------------------------------------------------
test.describe('D. Read-only guard', () => {
  test('REQ-FUNC-AUTH.4 only allow-listed controls exist, none is named with a write verb, and there is no form, link or input', async ({ page }) => {
    await aggregatorLogin(page)
    for (const selector of ['form', 'a[href]', '[role="link"]', '[contenteditable]', '[draggable="true"]', 'input', 'textarea']) {
      await expect(page.locator(selector), selector).toHaveCount(0)
    }
    const controls = await page.evaluate((selector) => {
      const nameOf = (el: Element) => {
        const label = el.getAttribute('aria-label')
        if (label) return label.trim()
        const labels = (el as HTMLSelectElement).labels
        if (labels && labels.length > 0) {
          const copy = labels[0].cloneNode(true) as Element
          copy.querySelectorAll(el.tagName).forEach((child) => child.remove())
          return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
        }
        return (el.textContent ?? '').replace(/\s+/g, ' ').trim()
      }
      return [...document.querySelectorAll(selector)].map(nameOf)
    }, INTERACTIVE_SELECTOR)
    expect(controls.length).toBeGreaterThan(0)
    for (const name of controls) {
      expect(ALLOWED_CONTROL_NAMES as readonly string[], `control "${name}"`).toContain(name)
      expect(name, `control "${name}"`).not.toMatch(WRITE_VERBS)
    }
    // The accessibility tree agrees: every button and combobox is allow-listed.
    const tree = await page.locator('body').ariaSnapshot()
    const interactive = [...tree.matchAll(/^\s*- (button|combobox|link|textbox|checkbox|radio|switch|slider|spinbutton|searchbox|menuitem|tab)(?=[ :]|$)(?: "([^"]*)")?/gm)]
    expect(interactive.length).toBeGreaterThan(0)
    for (const [, role, name] of interactive) {
      expect(['button', 'combobox'], `role of "${name}"`).toContain(role)
      expect(ALLOWED_CONTROL_NAMES as readonly string[], `"${name}"`).toContain(name)
    }
  })

  test('REQ-FUNC-AUTH.4 Tab visits exactly the allow-listed controls, in DOM order', async ({ page }) => {
    await aggregatorLogin(page)
    const expected = await page.evaluate((selector) => {
      const nameOf = (el: Element) => {
        const labels = (el as HTMLSelectElement).labels
        if (labels && labels.length > 0) {
          const copy = labels[0].cloneNode(true) as Element
          copy.querySelectorAll(el.tagName).forEach((child) => child.remove())
          return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
        }
        return (el.textContent ?? '').replace(/\s+/g, ' ').trim()
      }
      ;(document.activeElement as HTMLElement | null)?.blur()
      return [...document.querySelectorAll(selector)].map(nameOf)
    }, TABBABLE_SELECTOR)
    expect(expected).toEqual(['Sign out', 'Period', 'Per page'])
    const visited: string[] = []
    for (let step = 0; step < expected.length; step += 1) {
      await page.keyboard.press('Tab')
      visited.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLSelectElement
          const labels = el.labels
          if (labels && labels.length > 0) {
            const copy = labels[0].cloneNode(true) as Element
            copy.querySelectorAll(el.tagName).forEach((child) => child.remove())
            return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
          }
          return (el.textContent ?? '').replace(/\s+/g, ' ').trim()
        }),
      )
    }
    expect(visited).toEqual(expected)
  })

  test('REQ-FUNC-AUTH.4 clicking every cell, row, KPI card and bar makes no request and keeps the URL', async ({ page, apiRequests }) => {
    await aggregatorLogin(page)
    const url = page.url()
    const before = apiRequests.length
    const targets = page.locator('td, th, tr, dl > div, dt, dd, section li, section li div')
    const count = await targets.count()
    expect(count).toBeGreaterThan(60)
    for (let index = 0; index < count; index += 1) {
      const target = targets.nth(index)
      if (await target.isVisible()) await target.click({ force: true })
    }
    expect(apiRequests.length).toBe(before)
    expect(page.url()).toBe(url)
    await expect(page.getByRole('table')).toBeVisible()
  })

  test('REQ-FUNC-AUTH.4 every API request of the session is a GET (except the login POST), on aggregate paths, with no ids and the aggregator token only', async ({ page, apiRequests }) => {
    await aggregatorLogin(page)
    await page.getByLabel('Period').selectOption({ label: 'Last month' })
    await expect(kpi(page, 'Total volume (litres)')).toContainText('4071.00')
    await page.getByLabel('Per page').selectOption('50')
    await expect(page.getByRole('table')).toBeVisible()
    // The dev server also serves source modules under /src/api/: only real API calls (/api/v1/) count.
    const calls = apiRequests.filter((request) => new URL(request.url).pathname.startsWith('/api/v1/'))
    const rest = calls.filter((request) => new URL(request.url).pathname !== LOGIN_PATH)
    expect(rest.length).toBeGreaterThanOrEqual(9)
    for (const request of rest) {
      const url = new URL(request.url)
      expect(request.method, url.pathname).toBe('GET')
      expect(API_PATHS as readonly string[], url.pathname).toContain(url.pathname)
      for (const key of url.searchParams.keys()) expect(ALLOWED_QUERY_KEYS as readonly string[]).toContain(key)
      expect(request.url).not.toMatch(/farmerId|collectionCenterId/i)
      expect(request.body ?? '').not.toMatch(/farmerId|collectionCenterId/i)
      expect(request.authorization).toBe(`Bearer ${AGGREGATOR_TOKEN}`)
    }
    expect(calls.filter((request) => request.method !== 'GET').map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([`POST ${LOGIN_PATH}`])
  })
})

// ---------------------------------------------------------------------------------------------
// E. Failure and offline
// ---------------------------------------------------------------------------------------------
test.describe('E. Failure and offline', () => {
  test('REQ-FUNC-AUTH.4 one failing request (HTTP 500) shows the error, "Showing the previous figures.", and Try again recovers', async ({ page, allowConsole }) => {
    allowConsole.push(HTTP_4XX)
    await aggregatorLogin(page)
    await failFetch(page, '/api/v1/aggregate/quality', 500)
    await page.getByLabel('Period').selectOption({ label: 'Last month' })
    await expect(page.getByText(/Could not load the network overview/)).toBeVisible()
    await expect(page.getByText('Showing the previous figures.')).toBeVisible()
    await expect(page.getByText('Injected failure')).toHaveCount(0)
    await expect(kpi(page, 'Total volume (litres)')).toContainText('4461.50')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByText(/Could not load the network overview/)).toHaveCount(0)
    await expect(kpi(page, 'Total volume (litres)')).toContainText('4071.00')
  })

  test('REQ-NF-RELY-5.1 offline shows the notice and keeps the last figures; a 401 on the next request ends the session with the notice', async ({ page, allowConsole }) => {
    allowConsole.push(HTTP_4XX)
    await aggregatorLogin(page)
    await setOffline(page, true)
    await expect(page.getByText(/You are offline/)).toBeVisible()
    await expect(kpi(page, 'Total volume (litres)')).toContainText('4461.50')
    await expect(page.getByRole('table')).toBeVisible()
    await setOffline(page, false)
    await expect(page.getByText(/You are offline/)).toHaveCount(0)
    await failFetch(page, '/api/v1/aggregate/', 401, 10)
    await page.getByLabel('Period').selectOption({ label: 'Last month' })
    await expect(page).toHaveURL(/\/aggregator\/login$/)
    await expect(page.getByText('Your session has ended. Please sign in again.')).toBeVisible()
    expect(await everythingStored(page)).not.toContain(AGGREGATOR_TOKEN)
  })
})
