// Shared by the Aggregator read-only guard (Vitest) and the aggregator e2e walkthrough (Playwright).
// REQ-FUNC-AUTH.4: "no edit/create/delete affordance exists anywhere on the page". Not a test file and
// no test-runner imports: the e2e specs import the constants from here.

/**
 * The ONLY accessible names an interactive element on the Aggregator dashboard may have.
 * "Reload" appears only when a new app version is waiting (UpdateBanner). It never writes data; it reloads the
 * page, which signs the in-memory session out. The person chooses it. It is absent in every normal state.
 */
export const ALLOWED_CONTROL_NAMES = ['Sign out', 'Previous', 'Next', 'Try again', 'Period', 'Per page', 'Reload'] as const

/** No control may be named with one of these verbs (headings such as "Reversed" or "Disbursed" are not controls). */
export const WRITE_VERBS =
  /\b(edit|create|add|new|save|submit|update|delete|remove|approve|reverse|disburse|export|download|upload|import|send|reply|confirm)\b/i

export const API_PATHS = ['/api/v1/aggregate/volume', '/api/v1/aggregate/quality', '/api/v1/aggregate/payouts'] as const
export const ALLOWED_QUERY_KEYS = ['from', 'to', 'page', 'limit'] as const

/** Anything a person could click, type into, drag or tab to. */
export const INTERACTIVE_SELECTOR = [
  'button',
  'select',
  'summary',
  'a',
  'input',
  'textarea',
  '[role="button"]',
  '[role="link"]',
  '[contenteditable]',
  '[draggable="true"]',
  '[tabindex]',
].join(', ')

/** Elements that Tab can reach (a negative tabindex or a disabled control cannot be reached). */
export const TABBABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[contenteditable]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function textWithout(label: Element, ignored: Element): string {
  const copy = label.cloneNode(true) as Element
  for (const child of Array.from(copy.querySelectorAll(ignored.tagName))) child.remove()
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/** A small accessible-name computation: aria-label, aria-labelledby, an associated label, then the content. */
export function nameOf(element: Element): string {
  const label = element.getAttribute('aria-label')
  if (label) return label.trim()
  const ids = element.getAttribute('aria-labelledby')
  if (ids) {
    const named = ids
      .split(/\s+/)
      .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (named) return named
  }
  const labels = (element as HTMLInputElement).labels
  if (labels && labels.length > 0) return textWithout(labels[0], element)
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim()
}

const describe = (element: Element) => `${element.tagName.toLowerCase()} "${nameOf(element)}"`

/** Lists every way the page offers a write or navigation affordance. An empty list means read-only. */
export function readOnlyViolations(root: ParentNode): string[] {
  const found: string[] = []
  for (const element of Array.from(root.querySelectorAll('form, a[href], [role="link"], [contenteditable], [draggable="true"], input, textarea'))) {
    found.push(`forbidden element: ${describe(element)}`)
  }
  for (const element of Array.from(root.querySelectorAll(INTERACTIVE_SELECTOR))) {
    if (element.matches('[tabindex="-1"]') && !element.matches('button, select, summary, [role="button"]')) continue // focus targets, not controls
    const name = nameOf(element)
    if (!(ALLOWED_CONTROL_NAMES as readonly string[]).includes(name)) found.push(`control not in the allow-list: ${describe(element)}`)
    if (WRITE_VERBS.test(name)) found.push(`control named with a write verb: ${describe(element)}`)
  }
  return found
}

export interface SeenRequest {
  method: string
  url: string
  body: string | null
  authorization: string | null
}

/** Network rules: GET only, aggregate paths only, query keys from, to, page, limit, no ids, the aggregator token only. */
export function networkViolations(requests: SeenRequest[], token: string): string[] {
  const found: string[] = []
  for (const request of requests) {
    const url = new URL(request.url)
    if (request.method !== 'GET') found.push(`${request.method} ${url.pathname}`)
    if (!(API_PATHS as readonly string[]).includes(url.pathname)) found.push(`path ${url.pathname}`)
    for (const key of url.searchParams.keys()) {
      if (!(ALLOWED_QUERY_KEYS as readonly string[]).includes(key)) found.push(`query key ${key}`)
    }
    if (/farmerId|collectionCenterId/i.test(request.url) || /farmerId|collectionCenterId/i.test(request.body ?? '')) {
      found.push(`id in ${url.pathname}`)
    }
    if (request.authorization !== `Bearer ${token}`) found.push(`Authorization of ${url.pathname}`)
  }
  return found
}
