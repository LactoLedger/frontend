# Farmer Portal walkthrough test report

Spec: `e2e/portal-walkthrough.spec.ts` (helpers: `e2e/portal.helpers.ts`, shared fixture `e2e/roles.helpers.ts`), Playwright project `portal`, real Chromium, MSW mock mode, browser time zone fixed to `Asia/Colombo` (UTC+05:30), locale `en-GB`. The portal views are also in `e2e/ui-audit.spec.ts` (project `ui-audit`).

## Scope and honesty notes

- **No Farmer can log in on the real backend yet (TBD-20).** Nothing sets Farmer Portal credentials. These tests exercise the CLIENT against MSW mocks (`src/mocks`). A PASS means "the client behaves as the mock contract and the docs describe", not "the real API works". The backend portal endpoints are built, but they were not called here.
- **The Farmer Portal session is in memory only (decision D1).** Every `page.goto` or reload ends it AND re-seeds the mock data (module state in the page). Each test signs in once and moves with the navigation links, or with the router push trick (`pushState` + `popstate`) to "type a URL" without a page load. A reload while signed in must end on `/portal/login`: that is a feature and is asserted.
- **Time zone.** The mock sends receipt and Inquiry timestamps WITHOUT a zone, like the backend's `LocalDateTime`. The portal treats them as UTC. The browser runs in Asia/Colombo, so a missing UTC conversion would show a 5.5 hour error: the expected times in the tests (12:22 for 06:52 UTC, 16:00 for 10:30 UTC) are hard-coded from the seed.
- **React StrictMode** (dev server) runs effects twice, so a GET can be sent twice, the first copy aborted. Tests for GET requests therefore judge every copy (no query string, only `page` and `limit`) and the last one for the page number. POST requests are not affected: "exactly one POST" is asserted strictly.
- Every test also runs the automatic fixture check: no console error or warning, and no token, mobile number or other demo value printed by application code. The Farmer demo values (`mock-farmer-token`, `0771000001`, `0771000002`, `0771000003`) were added to the sensitive list. Browser "Failed to load resource" lines for refusals or dropped connections that a test provokes on purpose are allowed explicitly in that test, with a comment.
- No WCAG level is claimed (TBD-12 is open).

## Summary

| Area | PASS | FAIL | BLOCKED | MANUAL items |
|---|---|---|---|---|
| A Login and session | 12 | 0 | 0 | 2 |
| B Dashboard | 2 | 0 | 0 | 1 |
| C Receipts | 3 | 0 | 0 | 1 |
| D Inquiries | 8 | 0 | 0 | 1 |
| E Shell and the no-install note | 3 | 0 | 0 | 1 |
| F Cross-cutting | 1 | 0 | 0 | 0 |
| **Total `portal`** | **29** | **0** | **0** | **6** |

Plus 8 portal views x 2 sizes = 16 tests in project `ui-audit` (32 tests with the 16 Staff ones): all pass after the one fix listed under "Bugs and findings".

## A. Login and session

| Test case | Expected (REQ) | Result | Notes |
|---|---|---|---|
| Farmer 1 logs in: lands on /portal/dashboard, shell says "Farmer Portal", exactly Dashboard, Receipts, Inquiries, no Profile | AUTH.2, PORTAL.1 | PASS | |
| Farmer 3 (FEATURE_PHONE) and farmer 1 with a wrong password: the two messages are IDENTICAL, contain "contact your Collection Center", no "401", no server text, URL stays /portal/login | AUTH.2, ADR-0004 F4 | PASS | 401s provoked on purpose, allowed explicitly |
| Empty submit and a number with a space: inline errors with `aria-invalid`, no login request | NF-USAB-4.2 | PASS | |
| The login body has exactly `mobileNumber` and `password`; the number is not in the URL | AUTH.2 | PASS | |
| Logged out: /portal/dashboard, /portal/receipts, /portal/inquiries each go to /portal/login | PORTAL.1 | PASS | 3 tests |
| Signed in, reload ends on /portal/login; nothing containing the token in localStorage, sessionStorage, cookies or any IndexedDB record, before or after | AUTH.2 (D1) | PASS | |
| Sign out goes to /portal/login; pushing /portal/dashboard sends the Farmer back | PORTAL.1 | PASS | |
| Farmer pushes /farmers: lands on the Staff login, not a Staff screen | PORTAL.10 (client) | PASS | UX guard only; the backend decides |
| A Staff session pushes /portal/receipts: lands on /portal/login | PORTAL.10 (client) | PASS | |
| Session expiry (10 s mock session): /portal/login with "Your session has ended. Please sign in again." | AUTH.2 | PASS | port 5175 |

## B. Dashboard

| Test case | Expected (REQ) | Result | Notes |
|---|---|---|---|
| Farmer 1: three figures by caption, "Show the numbers" tables with two-decimal values (1250.00, 412.50, 2000.50, 22787.50), a "No delivery" month, no "balance" anywhere, no query string on the request | PORTAL.4, PORTAL.5 | PASS | |
| Farmer 2: the single "No deliveries yet" card, no figure | PORTAL.4 | PASS | |

## C. Receipts

| Test case | Expected (REQ) | Result | Notes |
|---|---|---|---|
| Farmer 1: 20 receipts on page 1, "LR" (never "CLR"), two decimals, no mobile number, no id, only Previous and Next as buttons, no links; Next requests page=2 and shows "Page 2 of 3"; every request has only page and limit | PORTAL.2, NF-PERF-1.4 | PASS | |
| Time: newest receipt (zone-less "2026-07-28T06:52:12") shows "28 Jul 2026, 12:22" and not 06:52; the receipt with "Z" shows "27 Jul 2026, 12:22" | PORTAL.2 | PASS | would fail without the UTC conversion |
| Farmer 2: "You have no receipts yet." | PORTAL.2 | PASS | |

## D. Inquiries

| Test case | Expected (REQ) | Result | Notes |
|---|---|---|---|
| The form region has one textbox, no select, combobox, listbox, radio or checkbox, and the static "goes to your own Collection Center" line | PORTAL.6 | PASS | |
| Send "Please call me back": body is exactly `{"inquiryText":"Please call me back"}`, success message, box cleared, new Inquiry first as "Waiting for a reply" | PORTAL.6 | PASS | |
| Double click on Send Inquiry: exactly ONE POST | TBD-36 item 5 | PASS | |
| Blank, whitespace-only, 1001 characters: inline errors, no POST; exactly 1000 is sent | NF-USAB-4.2 | PASS | |
| Lost response (`db.dropNextResponse`): "We could not confirm that your Inquiry was sent", text kept, list reloads and shows the saved Inquiry, no second POST after 1 s | TBD-36 | PASS | console lines from the cut connection allowed explicitly |
| Replied Inquiry shows the reply with its line break, "Sent 21 Jul 2026, 13:30" and "Reply received 22 Jul 2026, 16:00"; the open one shows "Waiting for a reply" and no reply block; no farmerId, collectionCenterId, inquiryId, "OPEN" or "REPLIED" in the page | PORTAL.9, PORTAL.10 | PASS | |
| Farmer 2 sees none of farmer 1's Inquiries | PORTAL.10 | PASS | |
| Offline: Send Inquiry disabled, offline notice, list stays; online again it works | NF-RELY-5.1 | PASS | |

## E. Shell and the no-install note

| Test case | Expected (REQ) | Result | Notes |
|---|---|---|---|
| The note is visible, a synthetic `beforeinstallprompt` adds no install button, OK hides the note | NF-USAB-4.4 | PASS | the real browser offer is MANUAL |
| The note is not on the Staff /intake/new page | NF-USAB-4.4 | PASS | |
| Layout at 360, 768 and 1280: bottom bar below 768, sidebar from 768, no horizontal scroll; the Online/Offline chip follows `setOffline` | NF-USAB-4.1 | PASS | |

## F. Cross-cutting

| Test case | Expected (REQ) | Result | Notes |
|---|---|---|---|
| A tour (dashboard, receipts, Inquiries, send, sign out): no request URL or body contains farmerId or collectionCenterId; every portal request carries `Bearer` with the portal token; the login request carries none | PORTAL.10 | PASS | the console check ran on every test |

## Acceptance criteria to tests

| Acceptance scenario (Gherkin of the task) | Unit tests | e2e tests |
|---|---|---|
| A Farmer with history opens the dashboard and sees only their own records: volume, quality and earnings charts, no balance, no comparison | `features/portal/dashboard/DashboardView.REQ-FUNC-PORTAL.4.test.tsx`, `DashboardView.REQ-FUNC-PORTAL.5.test.tsx`, `chartScale.REQ-FUNC-PORTAL.4.test.ts`, `features/portal/decimalText.REQ-FUNC-PORTAL.4.test.ts`, `features/portal/portalDiscipline.REQ-FUNC-PORTAL.4.test.ts`, `api/portalApi.REQ-FUNC-PORTAL.10.test.ts` | B "Farmer 1 ... three charts", B "Farmer 2", F "a tour never sends an id" |
| A Farmer sees the receipt history and the reply to an Inquiry next to the original | `features/portal/receipts/ReceiptsView.REQ-FUNC-PORTAL.2.test.tsx`, `features/portal/portalDateTime.REQ-FUNC-PORTAL.2.test.ts`, `features/portal/inquiries/InquiriesView.REQ-FUNC-PORTAL.9.test.tsx`, `InquiriesView.REQ-FUNC-PORTAL.6.test.tsx` | C (all three), D "the reply and its time sit next to the original" |
| A Farmer who is not eligible (feature phone, no portal credentials, or a wrong password) cannot sign in and sees the one combined message "We could not sign you in ... please contact your Collection Center." (decision D2; the original "not smartphone-enabled" wording cannot be met without weakening anti-enumeration) | `pages/portal/PortalLoginPage.REQ-FUNC-AUTH.2.test.tsx`, `auth/PortalAuthProvider.REQ-FUNC-AUTH.2.test.tsx` | A "Farmer 3 ... wrong password: the two messages are IDENTICAL" |

## Bugs and findings

Severity order: financial-integrity, security/privacy, functional, cosmetic.

- **Financial integrity:** none found.
- **Security / privacy:** none found. No portal request carried an id, the portal token was never in any storage, and a Staff token never reached a portal call (the portal request helper refuses to send without a portal token).
- **Functional:** none found.
- **PW-BUG-01 (cosmetic / contrast, FIXED).** Steps: sign in as a Farmer at 768 x 1024, run axe with colour-contrast enabled. Expected: no violation. Actual: `color-contrast (serious)` on the "Farmer Portal" subtitle in the sidebar (white at 70 % on the primary green is about 4.2:1). Cause: `src/components/shell/PortalShell.tsx` copied the Staff sidebar's `md:text-white/70`, which is fine on the dark Staff colour but not on the green. Fix: `md:text-white/90` (portal only; the Staff shell is unchanged). Caught by `ui-audit` (7 portal views at tablet size).
- **PW-BUG-02 (test, FIXED in the spec).** The first draft of two tests asserted exactly one GET; the dev server's StrictMode sends the GET twice (see the honesty notes). The tests now judge every copy. This is not an application defect: a production build mounts once.

## Observations (not failures)

- StrictMode duplicates GETs in the dev server only (see above).
- Receipt and Inquiry times are shown in the phone's own time zone, en-GB style ("28 Jul 2026, 12:22"). The format on a real phone follows the phone's locale.
- The Staff screens read zone-less timestamps as local time (see `docs/open-contract-questions.md`, P8). Not fixed here.

## Cannot be automated here (MANUAL, exact steps)

1. **Real Android phone at 360 px.** `npm run build && npm run preview` with a mock build is not available (mocks are dev only), so use `npm run dev:mock` on the LAN. Sign in as 0771000001 / demo-password; open Dashboard, Receipts (Next), Inquiries; send an Inquiry; sign out. Check that touch targets are comfortable and the charts are readable in sunlight. Then repeat as 0771000002 for the empty states.
2. **Real Farmer login against the backend.** Blocked by TBD-20 (nothing sets credentials). When it is possible: sign in with a SMARTPHONE Farmer, then with a FEATURE_PHONE Farmer and a wrong password, and check the message is the same.
3. **Real timestamps.** With the real backend, read one receipt's JSON in the browser network tab: does `deliveryTimestamp` end in "Z" or an offset? Compare the shown time with the SMS time.
4. **Real install offer.** The "nothing to install" note replaces any install button (start_url "/" opens the Staff login). Confirm on a phone that Chrome's own "Add to Home screen" does not mislead the Farmer, or decide on a portal start_url.
5. **A short trial with a real Farmer of low digital literacy:** the sign-in failure wording, reading the charts and the tables, writing and sending an Inquiry.
6. **Real device and browser matrix:** Safari on iOS and a low-end Android phone.

## Gaps (cannot be tested yet)

- Real portal authentication, authorization and cross-Farmer isolation (the backend enforces them; the client can only be shown to send no id and the right token).
- The SMS that goes out with a reply (BR-06) and the Inquiry reply itself from the Staff side to the Portal in one run (the Staff reply endpoint is mocked separately).
- A real Content-Security-Policy run and a real XSS review.

## Files

- `e2e/portal-walkthrough.spec.ts`, `e2e/portal.helpers.ts`
- `e2e/roles.helpers.ts` (Farmer demo values in `SENSITIVE`; `authorization` in `Recorded`)
- `e2e/ui-audit.spec.ts` (eight portal views added)
- `playwright.config.ts` (project `portal`)

## Results

Final runs on this machine (Windows, Chromium): `npm run verify` 624 unit tests passed; `portal` 29 passed; `ui-audit` 32 passed (16 Staff + 16 Farmer Portal); `roles` 85 passed (the helper change broke nothing); `sw` 6 passed. The `portal`, `roles` and `sw` projects ran together in 9.4 minutes; `ui-audit` ran separately in about 2 minutes. No retries, no flaky test.
