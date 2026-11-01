# Aggregator Management walkthrough test report

Spec: `e2e/aggregator-walkthrough.spec.ts` (helpers: `e2e/aggregator.helpers.ts`, shared fixture `e2e/roles.helpers.ts`), Playwright project `aggregator`, real Chromium, MSW mock mode, browser time zone fixed to `Asia/Colombo` (UTC+05:30), locale `en-GB`. The Aggregator views are also in project `ui-audit` (`e2e/ui-audit.spec.ts`). The same read-only rules run in Vitest (`src/features/aggregator/AggregatorReadOnly.REQ-FUNC-AUTH.4.test.tsx`), sharing the allow-list in `src/test/readOnlyGuard.ts`.

## Scope and honesty notes

- **No Aggregator can be provisioned yet (TBD-18).** These tests exercise the CLIENT against MSW mocks (`src/mocks`) and, in Vitest, against the three REAL backend response bodies kept verbatim in `src/mocks/realBackendFixtures.ts`. A PASS means "the client behaves as the contract and the docs describe", not "the real API works".
- **The session is in memory only.** Every `page.goto` or reload ends it and re-seeds the mock data. Each test signs in once and moves with the page controls or the router push trick.
- **Time zone.** Test group C fixes the browser clock to 2026-11-01 01:00 Colombo, which is still 31 October in UTC. A missing UTC conversion would show November. Expected dates are computed in the test with explicit `Date.UTC` arithmetic, not with the app's code.
- **React StrictMode** (dev server) mounts effects twice, so the FIRST load can send each GET twice (the first set aborted). The initial-load test judges every copy. Later loads send one set.
- **Fault injection.** `page.route` cannot intercept these calls: the MSW Service Worker answers them before Playwright sees them. Failures are injected by wrapping `window.fetch` in the page (`failFetch` in `e2e/aggregator.helpers.ts`); no network traffic is involved.
- **Paging is NOT tested in e2e.** The smallest page size is 20 and the mock has 6 Centers, so there is only one page. Paging (Next, Previous, page size, reset to page 1) is covered by the Vitest integration tests.
- Every test also runs the automatic fixture check: no console error or warning, and no token printed by application code.
- No WCAG level is claimed (TBD-12 is open).

## Results (what was actually run)

| Command | Result |
|---|---|
| `npx playwright test --project=aggregator` | 24 passed |
| `npx playwright test --project=ui-audit` | 38 passed (the 2 Aggregator views ran at 360x640, 768x1024 and 1280x800; the other views at the first two) |
| `npm run e2e` (all projects, one run) | 182 passed in 13.5 min: sw 6, ui-audit 38, roles 85, portal 29, aggregator 24. 0 failed, 0 flaky. |

### Closing run, 2026-11-02 (steps run one at a time, nothing else on the test ports)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no problems |
| `npm run test:run` | exit 0: 88 files, 746 tests passed (159 s) |
| `npm run build` | exit 0 |
| `npm run check:dist` | exit 0: "no mock code, no MSW worker, no mock file in the precache" |
| `npm run e2e` (separate run) | 182 passed in 12.5 min: sw 6, ui-audit 38, roles 85, portal 29, aggregator 24. 0 failed, 0 flaky. |
| `npm run smoke:aggregate` with no environment | usage message, exit code 2 (as designed) |
| `SMOKE_API_BASE=https://api.example.com ... node scripts/smoke-aggregate.mjs` | refused, exit code 2 (not localhost) |

The earlier `npm run verify` of the previous session failed on one test and two further runs of the full suite on a memory-pressured machine failed on three load-sensitive Staff tests. See "Flaky tests found and fixed" below. Two earlier closing attempts were killed externally (exit 137) and are not counted.

### Flaky tests found and fixed

Full-suite runs on this machine (about 2 GB of 16 GB free, Chrome and an IDE analyzer running) took 206 s instead of about 150 s, and these Staff tests failed in them, passing when run alone:

- `AuthProvider.grace ... a 401 while limited sets canSignInAgain`: the test mocks the offline grace window to 1000 ms of REAL time, so a slow run let the grace timer legitimately end the session mid-test. Fix: the mock window is now a getter and this test (which is about the 401, not the timer) widens it; reset after every test. The tests that observe the timer still use 1000 ms.
- `IntakeForm ... restores typed values after the session expires while typing`: the session expired 2.5 s of real time after seeding, racing the typing. Fix: a fake clock (`shouldAdvanceTime`) and an explicit advance after the values are typed; the assertions are unchanged (one more added: the typed Fat % is present before the expiry).
- `QueueBadgeLink ... links to /intake/new#saved-intakes`: failed to find the badge link within the 4 s async query limit under load. No wall-clock coupling was found in the test, so it was NOT changed. It passed 3 of 3 runs alone and in the closing full run. If it fails again under load, it needs a look at the queue badge's loading path.

Each of the three files passed 3 times in a row alone after the fixes (33 tests per run) and inside the closing full run.

| Area | PASS | FAIL |
|---|---|---|
| A Login and session | 11 | 0 |
| B Dashboard | 3 | 0 |
| C Period and time zone | 4 | 0 |
| D Read-only guard | 4 | 0 |
| E Failure and offline | 2 | 0 |
| **Total `aggregator`** | **24** | **0** |

## What each group proves

**A. Login and session (REQ-FUNC-AUTH.4, NF-USAB-4.2).** A valid login lands on `/aggregator/dashboard` inside the shell: "Aggregator Management", exactly one header button (Sign out), no navigation, no links. The login body has exactly `username` and `password`. A wrong password and a wrong username show the SAME generic message, with no "401" and no server text. An empty submit shows inline errors and sends no request. Logged out, the dashboard redirects to the login. A reload signs out and the token is in no localStorage, sessionStorage, cookie or IndexedDB store. Sign out returns to the login and the guard works again. A Staff session cannot open the dashboard. An Aggregator session pushed to `/farmers` or `/portal/dashboard` lands on the Staff or portal login, never on a Staff or Farmer screen. A 10 second mock session ends on `/aggregator/login` with "Your session has ended. Please sign in again."

**B. Dashboard.** KPI cards and table show the padded two-decimal values ("4461.50", never "4.46K", no currency symbol). Rows are in name-then-id order with both "Kandy Hills" rows; the zero-activity Center shows "0.00" and an en dash with the hidden reason. The subtitle and footnote are present and no `collectionCenterId` is in the DOM.

**C. Period and time zone.** "This month" sends no `from`/`to` and shows the UTC month. "Last month" and "Last 3 months (including this month)" send exactly `from`, `to`, `page`, `limit`, the same on all three endpoints, with the dates a UTC calendar gives. The loading status shows while new figures load, and the figures change.

**D. Read-only guard in a real layout engine (REQ-FUNC-AUTH.4 Gherkin).** No form, link, input, textarea, contenteditable or draggable element. Every interactive element is on the allow-list (Sign out, Previous, Next, Try again, Period, Per page), with no write verb in any name; the accessibility tree agrees. Tab visits exactly Sign out, Period and Per page in DOM order. Clicking every cell, row, KPI card and bar makes no request and keeps the URL. Every API request of the session is a GET (except the login POST), on the three aggregate paths, with query keys inside `from`, `to`, `page`, `limit`, no Farmer or Center id, and the aggregator token only.

**E. Failure and offline (REQ-NF-RELY-5.1).** One failing request (HTTP 500) shows the error text, "Showing the previous figures." and Try again, which recovers. Offline shows the notice and keeps the last figures. A 401 on the next request ends the session on `/aggregator/login` with the notice and nothing in storage.

**UI audit (REQ-NF-USAB-4.1).** "Aggregator login" and "Aggregator dashboard (loaded)" at 360x640, 768x1024 and 1280x800: 44x44 targets, no horizontal scrolling, axe with colour-contrast enabled. All pass with no change to the app and no exception.

## NOT run

- Any test against the real backend (no Aggregator can be provisioned, TBD-18).
- Paging in e2e (see above; covered in Vitest).
- Screen readers, real phones and tablets, and manual colour contrast review.
- Chromium only: no Firefox or Safari.

## Real-backend smoke (NOT run)

A reusable script, `npm run smoke:aggregate` (`scripts/smoke-aggregate.mjs`, helpers unit tested in `src/scripts/smokeAggregate.REQ-FUNC-AUTH.4.test.ts`), covers the real-backend checks. It is not part of `npm run verify`. It refuses to run unless the API host is localhost, 127.0.0.1 or [::1], and it never prints tokens, passwords or response bodies.

1. Create a fake Aggregator row in a LOCAL database only (TBD-18: no provisioning exists): a row in `aggregator_management_official` with a bcrypt hash made locally. Never commit it, never use a shared or production database. **Not run.**
2. Start the local backend, then set `SMOKE_API_BASE`, `SMOKE_AGG_USER`, `SMOKE_AGG_PASS` (and optionally `SMOKE_STAFF_USER`, `SMOKE_STAFF_PASS`) in the shell. **Not run.**
3. Run `npm run smoke:aggregate`. It checks: login (200, role, token, expiresAt; wrong password 401); the three aggregate GETs (contract shape, JSON numbers, the same Centers in the same order, no Farmer, Intake, Disbursement, Ledger or Staff key); validation 400s; no or garbage token 401; the boundary (the Aggregator token on `GET /api/v1/farmers`, `GET /api/v1/inquiries` and `POST /api/v1/intakes` must be 403); the Staff token on the aggregate routes (403); and it prints the three KPI totals to compare with a SQL SUM. **Not run: no Aggregator credentials exist and none were invented.**
