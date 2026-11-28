// Project `ui-audit`: every Staff view and every Farmer Portal view at phone and tablet size, in a real layout engine (MSW mock mode).
//   REQ-NF-USAB-4.1: touch targets of at least 44 x 44 CSS px, tablet and phone, no horizontal scrolling.
//   axe-core with colour-contrast ENABLED. TBD-12 is OPEN: no WCAG level is claimed anywhere.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createRequire } from 'node:module'

const AXE_PATH = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

const VIEWPORTS = [
  { name: 'phone 360x640', width: 360, height: 640 },
  { name: 'tablet 768x1024', width: 768, height: 1024 },
] as const

// Desktop first (SRS §4.1): the Aggregator views also run at a desktop size.
const AGGREGATOR_VIEWPORTS = [...VIEWPORTS, { name: 'desktop 1280x800', width: 1280, height: 800 }] as const

// Staff/Admin views also run at a desktop size with the sidebar beside the content (REQ-NF-USAB-4.1).
const STAFF_VIEWPORTS = [...VIEWPORTS, { name: 'desktop 1366x720', width: 1366, height: 720 }] as const

const MIN_TARGET = 44

/**
 * Intentional exceptions to the 44 x 44 rule. Every entry needs a reason; nothing is skipped silently.
 * `match` runs in the page and receives the element.
 */
const TARGET_EXCEPTIONS: { name: string; reason: string; match: string }[] = [
  // (none needed so far: add an entry here, with a reason, instead of weakening the check)
]

async function signInAs(page: Page, username: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill('demo-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/intake/new')
}

// Farmer Portal: the session is in memory, so after signing in move ONLY with the nav links.
async function signInAsFarmer(page: Page, mobile: string): Promise<void> {
  await page.goto('/portal/login')
  await page.getByLabel('Mobile number').fill(mobile)
  await page.getByLabel('Password').fill('demo-password')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/portal/dashboard')
}

const portalLink = (page: Page, name: 'Dashboard' | 'Receipts' | 'Inquiries') =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click()

interface AuditView {
  name: string
  open: (page: Page) => Promise<void>
  /** Defaults to phone and tablet. */
  viewports?: readonly { name: string; width: number; height: number }[]
}

const VIEWS: AuditView[] = [
  {
    name: 'Login',
    open: async (page) => {
      await page.goto('/login')
      await expect(page.getByRole('heading', { name: 'Staff/Admin Login' })).toBeVisible()
    },
  },
  {
    name: 'Intake',
    viewports: STAFF_VIEWPORTS,
    open: async (page) => {
      await signInAs(page, 'demo-admin')
      await expect(page.getByRole('heading', { name: 'Record milk intake' })).toBeVisible()
      await expect(page.getByText(/Farmer list updated/)).toBeVisible()
    },
  },
  {
    name: 'Farmers (one selected)',
    viewports: STAFF_VIEWPORTS,
    open: async (page) => {
      await signInAs(page, 'demo-admin')
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Farmers' }).click()
      await page.locator('table tbody button').first().click()
      await expect(page.locator('table tbody button[aria-current="true"]')).toHaveCount(1)
    },
  },
  {
    name: 'Collection Centers (Admin)',
    viewports: STAFF_VIEWPORTS,
    open: async (page) => {
      await signInAs(page, 'demo-admin')
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Collection Centers' }).click()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    },
  },
  {
    name: 'Inquiries',
    viewports: STAFF_VIEWPORTS,
    open: async (page) => {
      await signInAs(page, 'demo-admin')
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Inquiries' }).click()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    },
  },
  {
    name: 'Disbursements (one selected)',
    viewports: STAFF_VIEWPORTS,
    open: async (page) => {
      await signInAs(page, 'demo-admin')
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Disbursements' }).click()
      await page.getByRole('button', { name: /^View details/ }).first().click()
      await expect(page.locator('button[aria-current="true"]')).toHaveCount(1)
    },
  },
  {
    name: 'Disbursements (New Disbursement form open)',
    viewports: STAFF_VIEWPORTS,
    open: async (page) => {
      await signInAs(page, 'demo-admin')
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Disbursements' }).click()
      await page.getByRole('button', { name: 'New Disbursement' }).click()
      await expect(page.locator('form[aria-labelledby="new-disbursement-heading"]')).toBeVisible()
    },
  },
  {
    name: 'Portal login',
    open: async (page) => {
      await page.goto('/portal/login')
      await expect(page.getByRole('heading', { name: /Farmer Portal/ })).toBeVisible()
    },
  },
  {
    name: 'Portal dashboard (farmer 1)',
    open: async (page) => {
      await signInAsFarmer(page, '0771000001')
      await expect(page.getByRole('figure')).toHaveCount(3)
    },
  },
  {
    name: 'Portal dashboard (farmer 1, all numbers opened)',
    open: async (page) => {
      await signInAsFarmer(page, '0771000001')
      await expect(page.getByRole('figure')).toHaveCount(3)
      for (const summary of await page.getByText('Show the numbers').all()) await summary.click()
      await expect(page.locator('figure table:visible')).toHaveCount(3)
    },
  },
  {
    name: 'Portal dashboard (farmer 2, empty)',
    open: async (page) => {
      await signInAsFarmer(page, '0771000002')
      await expect(page.getByText(/No deliveries yet/)).toBeVisible()
    },
  },
  {
    name: 'Portal receipts (farmer 1)',
    open: async (page) => {
      await signInAsFarmer(page, '0771000001')
      await portalLink(page, 'Receipts')
      await expect(page.locator('main li')).toHaveCount(20)
    },
  },
  {
    name: 'Portal receipts (farmer 2, empty)',
    open: async (page) => {
      await signInAsFarmer(page, '0771000002')
      await portalLink(page, 'Receipts')
      await expect(page.getByText(/You have no receipts yet/)).toBeVisible()
    },
  },
  {
    name: 'Portal inquiries (farmer 1, replied and open)',
    open: async (page) => {
      await signInAsFarmer(page, '0771000001')
      await portalLink(page, 'Inquiries')
      await expect(page.getByText('Waiting for a reply')).toBeVisible()
      await expect(page.getByText('Replied')).toBeVisible()
    },
  },
  {
    name: 'Portal inquiries (validation error showing)',
    open: async (page) => {
      await signInAsFarmer(page, '0771000001')
      await portalLink(page, 'Inquiries')
      await page.getByRole('button', { name: 'Send Inquiry' }).click()
      await expect(page.getByText('Write your question first.')).toBeVisible()
    },
  },
  {
    name: 'Aggregator login',
    viewports: AGGREGATOR_VIEWPORTS,
    open: async (page) => {
      await page.goto('/aggregator/login')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    },
  },
  {
    name: 'Aggregator dashboard (loaded)',
    viewports: AGGREGATOR_VIEWPORTS,
    open: async (page) => {
      await page.goto('/aggregator/login')
      await page.getByLabel('Username').fill('demo-aggregator')
      await page.getByLabel('Password').fill('demo-password')
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL('**/aggregator/dashboard')
      await expect(page.getByRole('table')).toBeVisible()
    },
  },
  {
    name: '/403',
    open: async (page) => {
      await page.goto('/403')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    },
  },
  {
    name: '/404',
    open: async (page) => {
      await page.goto('/404')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    },
  },
]

/** Sanity guard for the audit itself: how many interactive elements were measured on this view. */
async function measuredCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      [...document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="option"], summary')].filter(
        (el) => el.checkVisibility({ checkVisibilityCSS: true }),
      ).length,
  )
}

interface TargetFinding {
  element: string
  width: number
  height: number
}

/** Measures every visible interactive element. For checkboxes and radios it measures what actually receives the tap. */
async function smallTargets(page: Page): Promise<TargetFinding[]> {
  return page.evaluate(
    ({ min, exceptions }) => {
      const selector = 'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="option"], summary'
      const describe = (el: Element) => {
        const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
        const id = el.id ? `#${el.id}` : ''
        return `${el.tagName.toLowerCase()}${id}${text ? ` "${text}"` : ''}`
      }
      const tapTarget = (el: Element): Element => {
        if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
          const label = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null)
          if (label) return label
        }
        return el
      }
      const findings: { element: string; width: number; height: number }[] = []
      for (const el of document.querySelectorAll(selector)) {
        if (!el.checkVisibility({ checkVisibilityCSS: true })) continue
        if (exceptions.some((exception) => el.matches(exception.match))) continue
        const rect = tapTarget(el).getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) continue
        if (rect.width < min - 0.5 || rect.height < min - 0.5) {
          findings.push({ element: describe(el), width: Math.round(rect.width * 10) / 10, height: Math.round(rect.height * 10) / 10 })
        }
      }
      return findings
    },
    { min: MIN_TARGET, exceptions: TARGET_EXCEPTIONS },
  )
}

async function axeViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: AXE_PATH })
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }> } }).axe
    const results = await axe.run(document, { rules: { 'color-contrast': { enabled: true } } })
    return results.violations.map(
      (violation) =>
        `${violation.id} (${violation.impact ?? 'n/a'}): ${violation.nodes
          .slice(0, 4)
          .map((node) => node.target.join(' '))
          .join(' | ')}`,
    )
  })
}

for (const view of VIEWS) {
  for (const viewport of view.viewports ?? VIEWPORTS) {
    test(`REQ-NF-USAB-4.1: ${view.name} at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await view.open(page)
      await page.waitForLoadState('networkidle')

      const measured = await measuredCount(page)
      console.log(`${view.name} @ ${viewport.name}: ${measured} interactive elements measured`)
      expect(measured, 'the audit must actually measure something').toBeGreaterThan(0)
      const targets = await smallTargets(page)
      expect.soft(targets, `touch targets below ${MIN_TARGET}x${MIN_TARGET} CSS px`).toEqual([])

      const scroll = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        // Elements sticking out on the right, to name the culprit when the page scrolls sideways.
        wide: [...document.body.querySelectorAll('*')]
          .filter(
            (el) =>
              el.checkVisibility() &&
              (el.getBoundingClientRect().right > window.innerWidth + 0.5 || el.scrollWidth > el.clientWidth + 1),
          )
          .slice(0, 8)
          .map(
            (el) =>
              `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} right=${Math.round(el.getBoundingClientRect().right)} scrollW=${el.scrollWidth} clientW=${el.clientWidth}`,
          ),
      }))
      expect.soft(scroll.scrollWidth, `no horizontal scrolling (wide elements: ${scroll.wide.join(' | ')})`).toBe(scroll.innerWidth)

      expect.soft(await axeViolations(page), 'axe violations (colour-contrast enabled)').toEqual([])
    })
  }
}

// Staff layout checks (not touch targets): geometry that the audit above cannot express.
for (const viewport of [
  { name: 'tablet 768x1024', width: 768, height: 1024 },
  { name: 'desktop 1366x720', width: 1366, height: 720 },
]) {
  test(`REQ-NF-USAB-4.1: Farmers search input and Order select have the same top at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await signInAs(page, 'demo-admin')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Farmers' }).click()
    const search = await page.getByLabel('Search by mobile number').boundingBox()
    const order = await page.getByLabel('Order').boundingBox()
    expect(search).not.toBeNull()
    expect(order).not.toBeNull()
    expect(Math.abs(search!.y - order!.y), 'same top').toBeLessThan(1)
    expect(Math.abs(search!.y + search!.height - (order!.y + order!.height)), 'same bottom').toBeLessThan(1)
    expect(search!.width, 'search is wider than Order').toBeGreaterThan(order!.width)
  })
}

for (const viewport of [
  { name: 'phone 360x640', width: 360, height: 640 },
  { name: 'tablet 768x1024', width: 768, height: 1024 },
  { name: 'desktop 1366x720', width: 1366, height: 720 },
]) {
  test(`REQ-NF-USAB-4.1: selecting a Farmer brings the details into the viewport at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await signInAs(page, 'demo-admin')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Farmers' }).click()
    await page.locator('table tbody button').first().click()
    const panel = page.getByRole('region', { name: /^Farmer \d/ })
    await expect(panel).toBeVisible()
    await expect(panel).toBeInViewport({ ratio: 0.2 })
    await expect(panel).toBeFocused()
    const top = await panel.evaluate((el) => el.getBoundingClientRect().top)
    expect(top, 'the panel starts inside the viewport').toBeGreaterThanOrEqual(-1)
    expect(top, 'the panel starts inside the viewport').toBeLessThan(viewport.height)
  })
}
