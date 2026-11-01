# Role walkthrough test report (Staff and Admin portal)

Spec: `e2e/role-walkthrough.spec.ts` (helpers: `e2e/roles.helpers.ts`), Playwright project `roles`, real Chromium, MSW mock mode.

## Scope and honesty notes

- **The backend does not exist yet.** These tests exercise the CLIENT against MSW mocks (`src/mocks`). A PASS means "the client behaves as the mock contract and the docs describe", not "the real API works".
- **TBD-07 (Staff vs Admin permission split) is OPEN.** The Admin-only controls (Create Staff/Admin account, Register a Collection Center, New Disbursement, Upload Proof of Payment, Flag, Create Reversal, Inquiry reply) are the *current assumption in the code*, not a confirmed rule. Hiding controls is UX only; the backend must enforce.
- Admin-only controls are **absent** for `demo-staff` (not rendered), not disabled. Staff on Disbursements instead see the text "Only a Collection Center Admin can change a Disbursement"; on Collection Centers "Only a Collection Center Admin can add accounts or register Collection Centers."
- Mock data resets on every full page load (module state in the page, `src/mocks/mockDb.ts`); each Playwright test also gets a fresh browser context. Tests therefore need no ordering, and navigate with the nav links after signing in. The session itself survives a reload (it is in IndexedDB).
- Session-expiry tests use a second mock server on port 5175 with `VITE_MOCK_SESSION_SECONDS=10`, set in `playwright.config.ts` (`env`), so `.env` was never touched.
- Every test also runs an automatic check: no console error/warning, and no token or personal data printed by application code. Browser "Failed to load resource ... 4xx" lines for refusals a test provokes on purpose are allowed explicitly in that test (`HTTP_4XX`). MSW's own logger is excluded and reported as RW-BUG-01.
- REQ ids in test names: the login ids (AUTH.1) and INTAKE.1 / PRICE.1 are my best mapping; they are not in `docs/frontend-traceability.md`. Please correct them against the SRS.
- Background Sync / Service Worker is covered by the existing `sw` project and not duplicated (MSW cannot see Service Worker requests).

## Summary (final run: 85 `roles` tests + 16 `ui-audit` tests, all passed)

| Area | Admin PASS | Staff PASS | Role-neutral PASS | FAIL | BLOCKED | MANUAL items |
|---|---|---|---|---|---|---|
| A Authentication and routing | 9 | 9 | 1 (demo-farmer) | 0 | 0 | 2 |
| B Shell and navigation | 4 | 4 | 0 | 0 | 0 | 2 |
| C Milk Intake | 6 | 6 | 0 | 0 | 0 | 1 |
| D Farmers | 5 | 5 | 0 | 0 | 0 | 0 |
| E Collection Centers | 6 | 4 | 0 | 0 | 0 | 0 |
| F Disbursements | 11 | 3 | 0 | 0 | 0 | 2 |
| G Inquiries | 3 | 2 | 0 | 0 | 0 | 1 |
| H Cross-cutting | 3 | 3 | 1 (logged out) | 0 | 0 | 2 |
| **Total** | **47** | **36** | **2** | **0** | **0** | **10** |

Counts are tests. "Admin" and "Staff" counts for a test written once per role are one each. Bugs found are listed below although the tests that touch them pass (they assert the current behaviour or work around it, and say so).

## A. Authentication and routing

| Test case | Role | Expected (ref) | Result | Notes |
|---|---|---|---|---|
| Valid login lands on /intake/new, own center shown | admin, staff | AUTH.1; ADR-0004 | PASS | |
| Wrong password shows "Sign-in failed. Check your username and password." | admin, staff | AUTH.1 | PASS | Chromium logs the 401; allowed explicitly |
| Empty fields show inline errors, `aria-invalid` | admin, staff | NF-USAB-4.2 | PASS | |
| No Collection Center selector; login body is only username and password | admin, staff | AUTH.3, SRS E.1 | PASS | |
| Logged-out visit to each Staff route goes to /login; unknown URL goes to /404 | admin, staff | AUTH.6, AUTH.3 | PASS | |
| Logout ends session, routes guarded again, auth record gone from IndexedDB | admin, staff | AUTH.1 | PASS | |
| Logout with an unsent Intake asks first, Cancel keeps session, OK keeps queue | admin, staff | NF-RELY-5.2 | PASS | |
| demo-farmer login goes to /403 | n/a | AUTH.6 | PASS | |
| Expiry while online ends session, banner "Your session has ended" | admin, staff | AUTH.5 | PASS | 10 s mock session |
| Expiry while offline: grace banner, only Intake link, Staff URL pushed through router returns to Intake, Intake still recordable, "Sign in to send" when back online | admin, staff | AUTH.5, NF-RELY-5.1 | PASS | Also covers "nav hides non-Intake links in limited mode" (B) |

## B. Shell and navigation

| Test case | Role | Expected | Result | Notes |
|---|---|---|---|---|
| Each of 5 nav links opens its page, exactly one `aria-current="page"` | admin, staff | NF-USAB-4.3 | PASS | Same 5 links for both roles |
| Online/Offline indicator and queue badge ("All Intakes sent", "1 waiting to send") | admin, staff | NF-RELY-5.1 | PASS | |
| Layout at 360, 768, 1280: bottom bar below 768, sidebar from 768, no horizontal scroll | admin, staff | NF-USAB-4.1 | PASS | |
| Install button appears on a simulated `beforeinstallprompt`, "Not now" hides it | admin, staff | NF-RELY-5.1 | PASS | Simulated event; the real browser offer is MANUAL |
| Update banner "A new version is ready." | admin, staff | NF-RELY-5.1 | MANUAL | Needs a second build with a new Service Worker; dev mode has no SW update |
| Real install prompt on a device | admin, staff | NF-RELY-5.1 | MANUAL | See manual list |

## C. Milk Intake

| Test case | Role | Expected | Result | Notes |
|---|---|---|---|---|
| Search by last digits (`4007`); no-consent Farmer (`4021`) shows "Consent not recorded", aria-disabled, cannot be picked, save blocked with "Choose a Farmer from the list.", no POST | admin, staff | INTAKE.1 (mapped), FARMCC.2 | PASS | |
| Volume / LR / Fat validation: empty, 0, negative, non-numeric, 3 decimals, too many integer digits, Fat 100.01; inline, `aria-invalid`, cleared when fixed; boundaries Fat 100, LR 0, volume 0.01 accepted | admin, staff | PRICE.7 | PASS | 17 cases per role; only the valid save reached the server |
| Online save shows server values (mock: NF 0, SNF 0, Payout 0); request body has volumeLiters, lr, fatPercent as numbers and no nf/snf/payout; "Record another Intake" resets all fields | admin, staff | PRICE.1 (mapped) | PASS | The mock returns fixed zeros, so this proves the client does not send or show computed values, not the real pricing |
| Offline save queued in IndexedDB (1 record, 0 POSTs), on reconnect exactly 1 POST | admin, staff | NF-RELY-5.1, 5.2 | PASS | Page-driven flush only; Background Sync is the `sw` project |
| Double-click on Record intake: 1 POST, 1 queue record | admin, staff | NF-RELY-5.2 | PASS | |
| Rejected save (server 404 after consent withdrawn in the mock): message under Farmer, values kept, not queued; values survive Farmers and back | admin, staff | NF-USAB-4.3 | PASS | The mock DB is changed from the test through the dev server module, no app code touched |

## D. Farmers

| Test case | Role | Expected | Result | Notes |
|---|---|---|---|---|
| Paged list (20 + 5), page size 50, sort by mobile number asc/desc, prefix search, "No Farmers match", state in URL and kept on reload | admin, staff | NF-PERF-1.4 | PASS | See RW-BUG-03 |
| Register Farmer: required mobile and phone type, >20 characters rejected, duplicate "This mobile number is already registered.", success, consent step needs the tick, body has only mobileNumber/phoneType/contactDetails, consent POST has an empty body (no client time), server time shown, list shows "Registration complete" | admin, staff | FARMCC.1, .2, .7; PDPA.2 | PASS | |
| Mobile number format: letters accepted | admin, staff | FARMCC.7 | PASS (observation) | SRS has no format rule; see RW-OBS-02. Test asserts current behaviour |
| Detail panel `?farmer=`: phone type change (Portal eligibility text follows), contact details, bank details validation and save; account number never in page or console; no bank details shows "Cash only", then "Bank and cash" | admin, staff | FARMCC.3, .4 | PASS | The mock returns no account number at all, not even masked, so the client never shows one |
| Offline: notice shown, rows and panel still visible, Register / Save contact / bank buttons disabled | admin, staff | NF-RELY-5.1 | PASS | |

## E. Collection Centers

| Test case | Role | Expected | Result | Notes |
|---|---|---|---|---|
| Own center and paged Staff/Admin list (2 accounts, role labels) | admin, staff | FARMCC.6 | PASS | |
| No `collectionCenter*` in any list URL query; no unexpected write requests while browsing | admin, staff | AUTH.3 | PASS | The Staff list path contains the own center id (route in the SRS) |
| Intake write body contains `collectionCenterId` | admin, staff | AUTH.3 | PASS (observation) | Contradicts the traceability wording, see RW-BUG-02 |
| Create Staff/Admin account: required fields, space in username, duplicate "This username is already in use.", success, list grows to 3, password field cleared, body is username/password/role only | admin | FARMCC.6 | PASS | |
| Register a Collection Center: required fields, name over 150, success notice (not visible to creator, TBD-18), body is name/region only | admin | FARMCC.5 | PASS | |
| Admin-only controls present | admin | AUTH.6 (TBD-07 open) | PASS | |
| Admin-only controls absent (not rendered) and notice shown | staff | AUTH.6 (TBD-07 open) | PASS | |

## F. Disbursements

| Test case | Role | Expected | Result | Notes |
|---|---|---|---|---|
| Paged list, status filter (Confirmed = 2), Farmer filter, clear filter, page size in URL; "800.50" and "1500.00" shown with their zeros | admin, staff | DISB.10; DISB.5 | PASS | Trailing zeros prove no number formatting or arithmetic |
| Detail `?d=`: audit chain (original, dispute reason, Reversal), "Show this Farmer's history", "This record reverses ...", no edit or delete control | admin, staff | DISB.6, DISB.10 | PASS | |
| No New Disbursement button, no Upload / Flag / Create Reversal on INITIATED, CONFIRMED, DISPUTED, FLAGGED, Reversal records; notice shown | staff | AUTH.6 (TBD-07 open) | PASS | |
| Action buttons match status: INITIATED Upload; CONFIRMED Flag; DISPUTED and FLAGGED Create Reversal; a Reversal record none | admin | DISB.4, .6, .7 | PASS | |
| New Disbursement: missing Farmer/frequency/amount, amount cases (empty, 0, -5, abc, 1.234, 14 digits), empty date, Bank disabled with "Add bank details first." for a Farmer without bank details, balance "12345.50" as received, success, body has number amount 500.25 and a UUID `Idempotency-Key`, one record created | admin | DISB.1, .2 | PASS | |
| Bank selectable after adding bank details; Bank Disbursement recorded | admin | DISB.2 | PASS | |
| Amount 999999: over-balance error under Amount, nothing created, form and entries kept | admin | DISB.1, invariant 4 | PASS | The mock does not know a balance; this checks the client's handling of the 409 |
| Amount 888888: "We could not confirm that this was saved...", list reloaded for the Farmer showing one record, retry reuses the same Idempotency-Key, still exactly one record | admin | DISB.1, ADR-0007 | PASS | |
| Upload Proof: missing file blocked; text file, fake .pdf, empty, over 10 MB refused with the right message; valid PDF; two-step confirm, Cancel sends nothing; confirm sends 1 PUT; status Confirmed; Flag then offered | admin | DISB.3, .4 | PASS | |
| Flag: reason required; two-step; Cancel changes nothing; status Disputed, Create Reversal offered | admin | DISB.6 | PASS | |
| Create Reversal: reason (prefilled with the dispute reason, cleared to test) and justification file required, wrong type refused, amount warning "This will add 2500 back...", two-step, Idempotency-Key sent, 1 record | admin | DISB.7 | PASS | See RW-OBS-04 |
| Lost response on a Reversal: only one record created, list reload shows "Reversed by", the Create Reversal form is withdrawn, 1 POST | admin | DISB.7 | PASS | See RW-OBS-03. Same-key replay is not reachable from the UI after the reload; covered at API level by the existing unit test |
| No balance or ledger arithmetic in the UI | admin, staff | DISB.5 | PASS | Shown as received (trailing zeros, constant balance). Static proof: the existing `ledgerDiscipline` unit test |
| True double-spend or over-balance enforcement | n/a | Invariant 4 | MANUAL | Needs the real backend |

## G. Inquiries

| Test case | Role | Expected | Result | Notes |
|---|---|---|---|---|
| Paged inbox: 5 items, 2 Replied, 3 Open, sent query is only `page` and `limit` | admin, staff | PORTAL.7, NF-PERF-1.4 | PASS | |
| No reply box and no Send reply button | staff | AUTH.6 (TBD-07 open), PORTAL.8 | PASS | |
| Composer only on Open items (3); empty reply "Write a reply first."; two-step send; Cancel sends nothing; reply shown, composers 3 to 2, 1 PUT | admin | PORTAL.8 | PASS | |
| Lost reply response: message "We could not confirm that the reply was sent...", typed text kept, no automatic resend, list reloaded | admin | PORTAL.8 | PASS | The mock has no drop switch for replies, so the request is cut in the page's `fetch` before sending. It proves the client protocol, not a server-saved-then-dropped reply (MANUAL) |

## H. Cross-cutting

| Test case | Role | Expected | Result | Notes |
|---|---|---|---|---|
| /403 and /404 render; "Go to sign in" works | logged out | AUTH.3 | PASS | |
| /403, /404 and unknown URL render; "Go to Intake" works | admin, staff | AUTH.3 | PASS | |
| Visit every page, panel and logout with the auto check on: no console errors or warnings | admin, staff | NF-USAB-4.2 | PASS | Excluding MSW's logger, RW-BUG-01 |
| Token not in localStorage, sessionStorage or cookies; it is in IndexedDB (`lactoledger-auth`) | admin, staff | AUTH.5; `docs/frontend-security-notes.md` | PASS (observation) | RW-OBS-01 |
| Touch targets 44 px, no horizontal scroll, axe contrast (existing `ui-audit`, unchanged) | admin | NF-USAB-4.1 | PASS | 16 of 16 passed. `ui-audit` signs in as admin only, so Staff-only views are not audited |

## Bugs and findings

Severity order: financial-integrity > security/privacy > functional > cosmetic. No financial-integrity bug found (within what the mocks can show).

### RW-BUG-01 (security/privacy, mock mode only) MSW prints whole requests and responses to the console
- Steps: `npm run dev:mock`, open DevTools, sign in. Console shows `Response {... body: {"token":"mock-token", ...}}`. Saving bank details prints the full account number from the request; Farmer lists print mobile numbers.
- Expected: no token, bank number or mobile number in the console (task H). Actual: MSW's default request logger prints them.
- Suspected: `src/main.tsx` `worker.start({ onUnhandledRequest: 'bypass' })` without `quiet: true`.
- Impact: dev/mock only. MSW is not in production builds (`npm run check:dist`), so no production leak. It would leak real values if someone ran mock mode with real data. Invariant broken: none.
- Fix suggestion (not applied): `quiet: true`.

### RW-BUG-02 (functional / security, low) Intake write body carries `collectionCenterId`
- Steps: record an Intake online, inspect `POST /api/v1/intakes`. Body: `farmerId, collectionCenterId, volumeLiters, lr, fatPercent`.
- Expected per `docs/frontend-traceability.md` (REQ-FUNC-AUTH.3): "The client never sends a Collection Center id in a list URL or write body". Actual: the own center id is sent in the Intake body (and the Staff list path contains it).
- Suspected: `src/features/intake/intakeValidation.ts` `toIntakeRequest*`. It is needed for the offline queue to remember which center a record belongs to; whether it must be sent to the backend is a contract question.
- Invariant: authorization. The backend must derive the center from the JWT and reject or ignore a mismatch (the mock answers 403). Either change the doc wording or stop sending it.

### RW-BUG-03 (functional, low) Two quick list-state changes lose the first one
- Steps: on /farmers choose Sort by "Mobile number" and, before the page re-renders, Order "Low to high". URL ends `?page=1&limit=50&order=asc`, the `sort` change is lost (seen once in a full run as a flaky test, then reproduced by cause).
- Expected: both in the URL. Actual: only the last.
- Suspected: `src/hooks/useListParams.ts` `update` uses the functional `setSearchParams`, which in React Router reads a stale snapshot when called twice in one tick.
- Invariant: none. A human is unlikely to trigger it; the test now waits for the URL between the two changes (the cause, not a longer timeout).

### Observations (not failures)
- RW-OBS-01: the session token is kept in IndexedDB (`lactoledger-auth`), readable by any script in the origin. This is the documented trade-off in `src/auth/tokenStore.ts` (the Service Worker needs it). Not in localStorage, sessionStorage or cookies.
- RW-OBS-02: Farmer mobile numbers have only a length rule (max 20), so letters are accepted. Full or partial numbers appear in the URL (`?search=0771234007`) and so in browser history.
- RW-OBS-03: after an unknown outcome on a Reversal, the "We could not confirm the Reversal" message sits inside the form. The reloaded list shows the Reversal, the form is withdrawn, and the message can disappear before it is read. This made one test flaky (cause found; the test now asserts only the end state).
- RW-OBS-04: the Reversal reason box is prefilled with the dispute reason, so a one-click confirm submits a reason the Admin did not retype.
- RW-OBS-05: the mock Intake endpoint always answers `mock-intake-1` and zeros, so the test cannot distinguish "server value shown" from a client that hard-codes zeros beyond the request body check.

## Cannot be automated here (MANUAL, exact steps)

1. **Update banner.** Build and serve v1, open and sign in, rebuild with any visible change, wait for the SW update, expect "A new version is ready." with a Reload button; click and confirm typed Intake values are not lost before you click.
2. **Real install prompt.** Chrome on Android or desktop over HTTPS (or localhost build via `npm run preview`): expect "Install LactoLedger on this device", "Not now" hides it, install works.
3. **Background Sync after the tab is closed.** Covered by `sw` project; repeat once on a real phone: go offline, save an Intake, close the app, go online, confirm one Intake on the stub or backend.
4. **Offline reload.** Reloading while offline works only in a production build with the Service Worker (`sw` project covers it).
5. **Server-saved then dropped Inquiry reply.** Needs the real endpoint: reply, cut the network after the server commits, confirm no second SMS after the Admin checks and resends.
6. **Real over-balance (409) and Ledger changes.** Needs the backend Ledger (Invariant 4).
7. **Touch targets and contrast as Staff.** `ui-audit` signs in as Admin only; repeat the 44 px / axe check signed in as `demo-staff` on Collection Centers, Disbursements, Inquiries.
8. **Real devices.** Safari/iOS and a low-end Android phone for the 360 px layout, camera "Take a photo" in Proof upload.
9. **Role split.** Confirm with the owner whether Staff may really upload proof, flag and create Reversals (TBD-07).
10. **Console on a production build.** Repeat the console check on `npm run preview` with the real backend, where MSW logging does not exist.

## Gaps (required by the SRS, cannot be tested yet)

- Backend not built: Intake pricing (NF, SNF, payout), Disbursement/Ledger, Proof of Payment storage, Reversal uniqueness, Inquiry reply and SMS, real authorization (every 403 here is a mock).
- The Farmer Portal (`/portal/*`) is tested in its own report: `docs/test-reports/portal-walkthrough.md`. The Aggregator page is still a placeholder.
- My Profile is not a route in the current client.
- Cross-center isolation can only be shown as "the client sends no center selector"; real isolation needs two centers on the backend.

## Files

Created: `e2e/role-walkthrough.spec.ts`, `e2e/roles.helpers.ts`, `docs/test-reports/role-walkthrough.md`.
Changed: `playwright.config.ts` (new project `roles`, second mock server on port 5175 with a 10 second session; `sw` and `ui-audit` projects untouched).

## Results

- `npm run lint`: pass.
- `npm run test:run`: 53 files, 515 tests passed.
- `npm run build`: pass.
- `npx playwright test --project=roles --project=ui-audit`: 101 passed, 0 failed (85 `roles`, 16 `ui-audit`), 9.6 minutes. The `sw` project was not run.
- Flaky tests found and explained: RW-BUG-03 (race in list params) and RW-OBS-03 (transient message). No retries or longer timeouts were added.
