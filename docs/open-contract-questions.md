# Open contract questions (for the owner)

One page, all five stages. Each row says what the frontend ASSUMES, the file that isolates the assumption (so a change is a one-file edit), and what must be decided or built in the backend or the SRS. "PROPOSED" means the frontend and the mocks already behave this way, but the SRS and the backend do not say so yet.

## A. Endpoints and headers that are not in the SRS or not built

| # | Item | What the frontend assumes | Isolated in | Needs (backend / SRS) |
|---|---|---|---|---|
| 1 | `Idempotency-Key` header on `POST /api/v1/intakes` (ADR-0007) | UUID v4 created at Save and sent unchanged on every attempt; first request 201, replay 200 with the original record, same key with a different body 409, missing key 400 | `src/features/intake/queue/sendIntake.ts`, `src/features/intake/intakeSubmitter.ts` | Add to SRS 4.3.4; implement; decide key retention (TBD-24). Production CORS must allow the header |
| 2 | `X-Recorded-At` header on `POST /api/v1/intakes` | ISO 8601 UTC captured at Save; an implausible value is ignored (server receipt time used), never an error | same as above | Add to SRS; implement; decide the tolerance (TBD-25) |
| 3 | `POST /api/v1/intakes` success body and decimal wire format | 2xx with the created record including `nf`, `snf`, `payoutAmount`; request decimals as JSON numbers; response decimals number or string, shown as received | `src/api/intakesApi.ts`, `src/api/types.ts`, `src/features/intake/classifyIntakeResult.ts` | Epic 5: confirm the body fields and whether decimals are numbers or strings |
| 4 | On-device retention of queued Intakes (TBD-26) | Synced records visible 24 h, a record stuck "syncing" re-sent after 2 min with the same key, 5 server errors before "failed" | `src/features/intake/queue/queueConfig.ts` | Decide retention and the retry policy |
| 5 | Inquiry list `GET /api/v1/inquiries?page&limit` | Scoped by the JWT center, newest first, items `inquiryId, farmerId, inquiryText, submissionTimestamp, replyText, replyTimestamp` (plus optional `status`, `collectionCenterId`) | `src/api/inquiriesApi.ts` | Add to SRS 4.3.4 (the query service exists, the controller does not) |
| 6 | Inquiry reply `PUT /api/v1/inquiries/:id/reply` | SRS body `{ replyText }`; 404 for an unknown id is assumed; the call is NOT idempotent, so after an unknown outcome the UI reloads and asks the Admin to check | `src/api/inquiriesApi.ts`, `src/features/inquiries/ReplyComposer.tsx` | Implement; consider an idempotency key so a retry cannot send the Farmer two SMS messages |
| 7 | Inquiry status values (TBD-17) | None used: "Replied" when `replyText` is present, otherwise "Open" | `src/features/inquiries/InquiryList.tsx` | Decide the status values |
| 8 | Disbursement list `GET /api/v1/disbursements?page&limit&status&farmerId` | Scoped by the JWT center, newest first; record fields per SRS B.6 in camelCase (`disbursementId, farmerId, method, amount, status` required; `initiatingStaffId, date, frequencyContext, disputeReason, reversalOfDisbursementId, createdAt, updatedAt` optional); `amount` number or string | `src/api/disbursementsApi.ts`, `src/api/types.ts` | Add to SRS 4.3.4; implement; confirm the field names and the wire format of `amount` |
| 9 | Disbursement detail `GET /api/v1/disbursements/:id` | One record, 404 if not found or not of the caller's center | `src/api/disbursementsApi.ts` | Add to SRS; implement |
| 10 | Flag `POST /api/v1/disbursements/:id/flag` | Body `{ reason }` (required, at most 500 characters); CONFIRMED moves to DISPUTED/FLAGGED and the updated record is returned; 400 if not CONFIRMED | `src/api/disbursementsApi.ts`, `src/features/disbursements/FlagForm.tsx` | Add to SRS (the SRS says a CONFIRMED Disbursement can be flagged but names no endpoint). Decide whether the new status is DISPUTED or FLAGGED (the enum has both; the UI treats them as one) |
| 11 | Balance read `GET /api/v1/farmers/:farmerId/ledger` | Returns `{ farmerId, balance }`; display only; any failure shows "Balance not available" | `src/api/disbursementsApi.ts` | Add to SRS (Ledger read); implement; decide who may read it |
| 12 | `Idempotency-Key` on `POST /api/v1/disbursements` and `POST /api/v1/disbursements/:id/reversal` (PROPOSED extension of ADR-0007) | One key per intent: created on the first attempt, reused only for a retry after an unknown outcome with identical values, regenerated after any definitive result or when a field changes. Replay 200 with the original, same key and different body 409, missing key 400 | `src/features/shared/intentKey.ts`, `src/api/disbursementsApi.ts` | Add to SRS and ADR-0007; implement; retention (TBD-24); CORS must allow the header |
| 13 | A second Reversal for the same original | The client hides the action once a Reversal is known, but a retry or a second Admin could still send another | `src/features/disbursements/DisbursementDetail.tsx` | REQUIRED in the backend: a unique `reversal_of_disbursement_id`, otherwise two Reversals would double-credit the Ledger |
| 14 | Proof of Payment and justification size limit | 10 MB (`PROOF_MAX_BYTES`), types PDF, JPEG, PNG only (client checks declared type or extension AND the first bytes); HTTP 413 means "File too large" | `src/features/disbursements/proofFile.ts` | Decide the real limit and put it in the SRS. Raise Spring's multipart limits (`spring.servlet.multipart.max-file-size` and `max-request-size`, default 1 MB) and the reverse proxy's (Nginx `client_max_body_size`, default 1 MB). Make the backend also validate type by content |
| 15 | Upload time | 120 s per upload (`UPLOAD_TIMEOUT_MS`); a timeout is an UNKNOWN outcome, never "failed" | `src/config/timeouts.ts` | Check that the proxy's read and send timeouts allow it |
| 16 | Disbursement cadence (REQ-FUNC-DISB.11) | There is no source for a Collection Center's configured cadence (the Collection Center has only name and region, FARMCC.5), so the form has an explicit Weekly/Monthly choice with NO default | `src/features/disbursements/NewDisbursementForm.tsx` | Decide where the cadence is configured (and add it to the Collection Center), or drop `frequencyContext` from the request |
| 17 | A correcting Disbursement is not linked to the Reversal | Shown through "Show this Farmer's history" (`?farmer=`), in date order | `src/features/disbursements/DisbursementDetail.tsx` | Decide whether the schema should link a correcting Disbursement to the Reversal (REQ-FUNC-DISB.10 wants it visible in the audit history) |
| 18 | State of the original after its Reversal, and of the Reversal record | The Reversal record is CONFIRMED on creation and cannot be flagged; the original keeps its DISPUTED/FLAGGED status | `src/features/disbursements/disbursementStatus.ts` | Confirm both |
| 19 | Error bodies | Logic uses the HTTP status only; only the `error` text is read for display; the old two-field body is tolerated | `src/api/http.ts`, `src/api/errors.ts` | Decide whether all error bodies move to the full envelope |
| 20 | Disbursement amount currency | None shown: amounts appear exactly as received, with no currency symbol | `src/features/disbursements/labels.ts` | Decide the currency and whether the server formats it |
| 21 | Viewing a stored Proof of Payment | Out of scope: the UI only uploads | none | Decide how an Admin may view or download a stored proof (and who may) |

## B. TBD items the frontend touches (all still OPEN)

| TBD | Where it shows up in the frontend | What the frontend does for now |
|---|---|---|
| TBD-03 | Reversal approval (`ReversalForm`) | Self-approved by the same Admin (DISB.8, currently adopted). No second approver UI; if decided otherwise, `ReversalForm` gains an approval state |
| TBD-06 | Session length | Never hardcoded: the client uses `expiresAt` from the login response. Offline grace mode (Stage 6) is a client convenience on top of it: see section C |
| TBD-07 | Staff and Admin permissions | Create, upload proof, flag and Reversal are Admin only in the UI (DISB.1/.6/.7 and the SRS 403 text). Staff see lists and details read-only. Farmer actions are open to both (as the backend is). Every action also handles 403 |
| TBD-11 | Styling framework | Tailwind CSS assumed (tokens in `src/index.css`) |
| TBD-12 | Accessibility level | NO WCAG level is claimed anywhere. axe-core runs on every Staff view; colour contrast needs a manual check |
| TBD-16 | Bank account format | Only the documented limits are enforced (name and holder at most 100 characters, number at most 50 characters and 150 bytes) |
| TBD-17 | Inquiry status values | See row 7 |
| TBD-18 | Bootstrapping a Collection Center's first Admin | A Collection Center created through the API is not visible to its creator and has no Admin yet; the UI says so |
| TBD-23 | Password policy | 8 characters minimum, 72 bytes maximum (backend assumptions); the client enforces only those two |
| TBD-24 | Idempotency key retention | See rows 1 and 12 |
| TBD-25 | `X-Recorded-At` tolerance | See row 2 |
| TBD-26 | On-device retention of queued Intakes | See row 4 |

## C. Offline grace mode (Stage 6, REQ-FUNC-AUTH.5, TBD-06 OPEN)

**What the client does.** When the session has expired, the browser is offline and less than `OFFLINE_GRACE_MS` has passed since `expiresAt`, the session goes into "limited" mode: Staff can keep recording Intakes on `/intake/new`, nothing else works, and nothing is sent. When the browser comes back online the app shows "Sign in to send" and does not log out by itself. After signing in again the queued Intakes are sent (once, with their original Idempotency-Key). The decision is the pure function `sessionPhase` in `src/auth/sessionPhase.ts`.

| # | Item | Assumed | Where | Owner decision needed |
|---|---|---|---|---|
| G1 | `OFFLINE_GRACE_MS` | 12 hours after `expiresAt` (ASSUMPTION, related to TBD-06). One named constant | `src/config/session.ts` | Confirm or change the window. It limits how long an expired session may keep recording Intakes offline |
| G2 | Backend token lifetime | Unchanged and still undefined (TBD-06). The grace window is NOT a replacement for it | none (backend) | **Recommendation: the backend token lifetime should cover at least one full collection shift**, so grace mode is the exception (a shift that overruns while offline) and not the normal way to work |
| G3 | Who recorded a queued Intake | A queued Intake carries no staff identity. The backend sees the identity of whoever signs in to send it | `src/features/intake/queue/queueTypes.ts` | **Attribution question for the owner:** is "recorded by whoever sends it" acceptable, or must the queue remember who was signed in when it was recorded (and the API accept that)? Changing it is out of scope for Stage 6 |
| G4 | `X-Recorded-At` in grace mode | A queued Intake keeps its entry time: the header is built from the `recordedAt` stored when the Intake was saved, never from the send time. Entering an Intake in grace mode and sending it hours later after a new login therefore still reports the original time (see row 2, TBD-25 tolerance) | `src/features/intake/intakeSubmitter.ts`, `src/features/intake/queue/sendIntake.ts` | The backend tolerance for old `X-Recorded-At` values must be at least the grace window plus the offline time (TBD-25) |
| G5 | 401 while limited | A 401 that slips through does not end the session. It only enables "Sign in to send", so the Farmer cache is not discarded before the user chose to sign in again | `src/auth/AuthProvider.tsx` | None |

## D. Farmer Portal (Prompt 1)

**Owner decisions before the pilot** (none is decided here; "today" is what the frontend does now):

1. **TBD-20, credential issuance.** Today: nothing sets Farmer Portal credentials, so no real Farmer can sign in and everything was tested against mocks. If unanswered, the Farmer Portal cannot go live at all.
2. **TBD-06, token lifetime vs the in-memory session.** Today: the session ends at the `expiresAt` the server sends (60 minutes placeholder) or on reload. If the lifetime is much shorter, Farmers sign in often; if much longer, a longer-lived token sits in page memory.
3. **TBD-19, no lockout.** Today: the UI claims none and shows one combined failure message. If lockout is added, the message and the 401 handling may need a distinct case (which would weaken the anti-enumeration of ADR-0004 F4).
4. **Timestamp wire format (P8).** Today: the portal reads a zone-less timestamp as UTC; the Staff screens read it as local time. If the backend sends a zone, nothing changes for the portal and Staff become correct; if it keeps omitting it, Staff screens can be off by 5.5 hours.
5. **Install and `start_url` (P12).** Today: no install button, a "nothing to install" note. If Farmers should install the app, a portal `start_url` (manifest change) is needed first or the icon opens the Staff login.
6. **Currency label (row 20).** Today: no currency symbol anywhere. If a symbol is required, one constant and the table headings change.
7. **TBD-35, dashboard assumptions.** Today: UTC months, simple average, default 6 months, no `months` sent. If they differ, the footnote and the chart labels are wrong.
8. **The Farmer's own lists carry `farmerId` and `collectionCenterId` (P13).** Today: the UI never renders them. If the backend omits them for the Farmer, nothing breaks (the UI does not read them).
9. **Scope: the Farmer's own profile view (REQ-FUNC-PORTAL.3).** Today: not built and not in the Farmer Portal task. The backend `GET /api/v1/portal/profile` exists (SRS 4.3.4) and SRS Appendix E.9 describes `/portal/profile`, but the SRS section 4.1 route table does not list that route. If it is required, a view, a route and a nav item are missing; if not, E.9 or the route table should be aligned.


| # | Item | Assumed / decided | Where | Owner decision needed |
|---|---|---|---|---|
| P1 | Identical 401 on portal login (D2) | By design (ADR-0004 F4/F6, anti-enumeration) the backend gives the same 401 for an unknown number, a wrong password, a FEATURE_PHONE Farmer and a SMARTPHONE Farmer without portal credentials. The client shows ONE combined message ("We could not sign you in. ... please contact your Collection Center."). The original "not smartphone-enabled" Gherkin message cannot be met without weakening anti-enumeration | `src/pages/portal/PortalLoginPage.tsx` | None, unless the owner wants to relax anti-enumeration (not recommended) |
| P2 | No credential issuance (TBD-20) | No code sets `portal_credentials_hash`, so no real Farmer can sign in. Mocks (`src/mocks/handlers.ts`) are the only way to see the Farmer Portal screens. A manual local workaround (hash set by hand in MySQL) is in README.md, 'Testing the Farmer Portal against the real backend'. | `src/mocks/handlers.ts` | Decide who issues Farmer Portal credentials (Component 2) |
| P3 | No lockout (TBD-19) | The UI does not claim any lockout or attempt limit | none | Decide on brute-force protection |
| P4 | Mobile number format (TBD-27) | The client only mirrors the backend rule (no whitespace, 1 to 20 characters); no Sri Lankan format check | `src/auth/portalLoginValidation.ts` | Decide the stored format |
| P5 | Token lifetime (TBD-06) | Never hardcoded; the session ends at the `expiresAt` the server returns | `src/auth/PortalAuthProvider.tsx` | Confirm the lifetime |

| # | Item | Assumed / decided | Where | Owner decision needed |
|---|---|---|---|---|
| P6 | Dashboard assumptions (TBD-35, OPEN) | Months are UTC calendar months, the quality trend is a simple average per Intake (not volume-weighted), "paid" and "reversed" follow the backend definitions (CONFIRMED, DISPUTED, FLAGGED originals; Reversal Disbursements), the window defaults to 6 months and is capped at 24. The client sends NO `months` parameter and shows the footnote "Months are calendar months in UTC." | `src/features/portal/dashboard/*`, `src/mocks/handlers.ts` | Confirm or change each assumption |
| P7 | Decimal wire format on the dashboard | The backend sends BigDecimal as a JSON NUMBER, so trailing zeros are lost (12.50 arrives as 12.5, 1250.00 as 1250). SRS 4.3.4 says scale 2, so the client pads to two decimals by TEXT only (`toScale2Text`: no rounding, no parsing). If the backend ever sends strings nothing changes. The Farmer-facing currency is still undecided (row 20), so no currency symbol is shown | `src/features/portal/decimalText.ts` | Decide number or string on the wire, and the currency |

| # | Item | Assumed / decided | Where | Owner decision needed |
|---|---|---|---|---|
| P8 | Timestamp wire format | The backend uses Java `LocalDateTime` (`ReceiptHistoryRow.deliveryTimestamp`, `InquiryRow` timestamps) and sets no Jackson time configuration, so Spring Boot writes ISO text WITHOUT a zone ("2026-07-30T06:52:12"). The server clock is UTC. The portal treats a zone-less value as UTC (`toUtcIso`) and shows it in the phone's time zone; a value with "Z" or an offset is used as is. The Staff `formatTime` does `new Date(iso)`, which reads a zone-less value as LOCAL time: if the backend omits "Z", Staff screens can be off by the zone offset (5.5 hours in Sri Lanka). Not fixed here | `src/features/portal/portalDateTime.ts`, `src/features/farmers/management/labels.ts` | Decide a zoned format on the wire (preferred) or fix the Staff screens |
| P9 | Inquiry rules (TBD-36) | 1 to 1000 characters after trimming; body only `{ inquiryText }`; there is NO duplicate protection, so two identical posts make two Inquiries; one reply per Inquiry; the reply is also sent by SMS (BR-06). After a network error or 5xx the client keeps the text, reloads the list, asks the Farmer to check "Your past Inquiries" and never resends by itself | `InquiryForm.tsx` | Confirm, and consider an idempotency key |
| P10 | Inquiry status (TBD-17) | `status` is never used for logic. "Replied" means `replyText` is present. The portal mock uses OPEN/REPLIED; the Staff mock seeds still say SUBMITTED | `PortalInquiryList.tsx` | Decide the values |
| P11 | "LR" label (TBD-01) | The receipt field `lrClr` is shown to the Farmer as "LR", never "CLR" | `ReceiptList.tsx` | Confirm the name |
| P12 | Install decision (REQ-NF-USAB-4.4) | No install button for Farmers. The PWA `start_url` is "/", which redirects to the Staff login, so an installed icon would open the wrong screen. Instead the portal shows "You do not need to install an app." Offering install to Farmers needs a portal `start_url` (a manifest change) first | `src/features/portal/NoInstallNote.tsx` | Decide whether to add a portal start_url and install |
| P13 | Own-list ids | The Farmer's own Inquiry list carries `farmerId` and `collectionCenterId`, which the UI never renders | `PortalInquiryList.tsx` | Consider omitting them for the Farmer |

## E. Aggregator Management (Prompt 2)

1. **TBD-38 (a to e), aggregate contract.** (a) Routes, paths and period rules (UTC days, inclusive, default current UTC month, at most 366 days): ASSUMED by the backend, not confirmed by the SRS. (b) Payout meanings ("earned" is the stored Intake payout, "paid" and "reversed" follow ADR-0014 D9). (c) An average is the overall sum divided by the Intake count at scale 2 (not volume-weighted, not a mean of the Center averages). (d) A Disbursement counts in its Farmer's Collection Center, so a future Farmer transfer would move past Disbursements to the new Center. (e) Small-cohort disclosure, see item 6. Today: the frontend shows what the backend sends. If any of these change, the dashboard labels and footnotes need a matching edit.
2. **TBD-18, no way to provision an Aggregator in production.** Today: the login exists, but no code creates an Aggregator account, so no real Aggregator can sign in; only the mock identity works. The UI offers no account creation. Decision needed: who creates Aggregator accounts.
3. **TBD-19, no lockout.** Today: the login page claims no lockout or attempt limit and shows one generic text for every 401.
4. **TBD-06, session length.** Today: never hardcoded; the session ends at the `expiresAt` the server returns. The token is in memory, so a reload also ends it.
5. **Missing route row in SRS §4.1.** `/aggregator/login` (and the `/aggregator` redirect) are not in the §4.1 route table. The prototype also notes that no separate login screen is specified. Decision needed: add the rows or confirm another entry point.
6. **Small-cohort disclosure risk.** A Collection Center with very few Farmers can make an aggregate row effectively individual data (Constraint 8a). The backend implements no threshold, suppression or merging, and the frontend does not add one: every Center is shown as received. Decision needed before pilot go-live.
7. **Decimal wire format: RESOLVED** by the backend's real responses: BigDecimal is sent as a JSON number (43.50 arrives as 43.5). The dashboard pads to two places with text operations (see `api-assumptions.md`).
8. **Period presets and the meaning of "Last 3 months".** The dashboard offers "This month", "Last month" and "Last 3 months (including this month)" (UTC days). Decision needed: are these the right presets, and does "Last 3 months" include the current month?
9. **Region grouping.** Wanted or not? It would need a backend endpoint; the client will not sum Centers by region.
10. **Small-cohort disclosure (TBD-38 e).** Open, see item 6: the per-Center table can single out a Center with very few Farmers.

### Proposed backend documentation edits (for the owner; the backend repo is not edited from here)

11. **Add a route row to SRS section 4.1** (answers item 5): `Authentication View (Aggregator Management) | /aggregator/login | Aggregator Management | Login form issuing a JWT for the read-only aggregate scope, per REQ-FUNC-AUTH.4. (The route /aggregator redirects to /aggregator/dashboard.)`
12. **Add one sentence to knowledge_base.md under Aggregator Management:** "Aggregate means grouped by Collection Center; a Disbursement is counted in its Farmer's Collection Center (ADR-0016 D7)." (This matches item 1 d: a future Farmer transfer would move past Disbursements to the new Center.)
