# API assumptions

One row per endpoint the frontend calls. Later stages append rows. "Implemented" means implemented in the backend repo.

| Endpoint | Source | Implemented in backend | Used by |
|---|---|---|---|
| `POST /api/v1/auth/staff/login` | SRS §4.3, ADR-0004 | yes | Stage 1 (Login) |
| `GET /api/v1/collection-centers` | SRS §4.3.4 | yes | Stage 1 (own Collection Center in the shell) |
| `GET /api/v1/farmers` | SRS §4.3.4 | yes | Stage 2 (Farmer cache and lookup) |
| `POST /api/v1/intakes` | SRS §4.3.4 (Epic 5) | **no** (mocked in `src/mocks/handlers.ts`, stubbed in `scripts/stub-api.mjs`) | Stage 2 (online submit); Stage 3 (offline queue) |
| `POST /api/v1/intakes`, request header `Idempotency-Key: <UUID v4>` | **PROPOSED, pending SRS edit (ADR-0007)** | **no** | Stage 3 |
| `POST /api/v1/intakes`, request header `X-Recorded-At: <ISO 8601 UTC>` | **PROPOSED, pending SRS edit (ADR-0007)** | **no** | Stage 3 |
| `POST /api/v1/farmers` | SRS §4.3.4 (Component 2) | yes | Stage 4 (Register New Farmer) |
| `POST /api/v1/farmers/:id/consent` | SRS §4.3.4 | yes | Stage 4 (consent step) |
| `PUT /api/v1/farmers/:id/bank-details` | SRS §4.3.4 | yes | Stage 4 (Farmer detail) |
| `PATCH /api/v1/farmers/:id/phone-type` | SRS §4.3.4 | yes | Stage 4 (Farmer detail) |
| `PATCH /api/v1/farmers/:id/contact-details` | ADR-0006 addendum 4e (a backend assumption, not an SRS table) | yes | Stage 4 (Farmer detail) |
| `GET /api/v1/farmers` (page, limit, search = exact mobile number, sort = `createdAt` only, order) | SRS §4.3.4 | yes | Stage 2 (cache), Stage 4 (list) |
| `GET /api/v1/farmers/:id` | SRS §4.3.4 | yes | Stage 4 (Farmer detail) |
| `POST /api/v1/collection-centers` | SRS §4.3.4 | yes (Admin only) | Stage 4 |
| `GET /api/v1/collection-centers`, `GET /api/v1/collection-centers/:id` | SRS §4.3.4 | yes (own center only) | Stage 1, Stage 4 |
| `GET /api/v1/collection-centers/:id/staff` | SRS §4.3.4 | yes (own center only) | Stage 4 (Staff/Admin list) |
| `POST /api/v1/collection-centers/:id/staff` | SRS §4.3.4 | yes (Admin only, own center only) | Stage 4 (Create Staff/Admin account) |
| `PUT /api/v1/inquiries/:id/reply` | SRS §4.3.4 (body `{ replyText }`; 404 for an unknown id is assumed) | yes (mocked here) | Stage 4 (Inquiry reply, Admin only) |
| `GET /api/v1/inquiries?page&limit` | SRS §4.3.4 (InquiryController `GET /api/v1/inquiries`) | yes (mocked here) | Stage 4 (Inquiry inbox) |
| `POST /api/v1/disbursements` | SRS §4.3.4 (body `{ farmerId, method, amount, date, frequencyContext }`) | **no** (mocked) | Stage 5 (New Disbursement, Admin only) |
| `POST /api/v1/disbursements`, `POST /api/v1/disbursements/:id/reversal`, request header `Idempotency-Key: <UUID v4>` | **PROPOSED extension of ADR-0007, not in the SRS** | **no** | Stage 5 |
| `PUT /api/v1/disbursements/:id/proof-of-payment` (multipart, field `proofFile`) | SRS §4.3.4 | **no** (mocked) | Stage 5 (Proof of Payment, Admin only) |
| `POST /api/v1/disbursements/:id/reversal` (multipart, fields `justificationFile`, `reason`) | SRS §4.3.4 | **no** (mocked) | Stage 5 (Reversal, Admin only) |
| `GET /api/v1/disbursements?page&limit&status&farmerId` | Built in the backend; read shape TBD-39 | yes (mocked here) | Stage 5 (list) |
| `POST /api/v1/auth/portal/login` (body `{ mobileNumber, password }`) | SRS REQ-FUNC-AUTH.2, ADR-0004 F2 to F4 | yes (mocked: no code sets portal credentials, TBD-20) | Farmer Portal login |
| `GET /api/v1/portal/receipts?page&limit` | SRS §4.3.4 | yes (mocked here because no Farmer can log in, TBD-20) | Farmer Portal Receipts (`features/portal/receipts`) |
| `GET /api/v1/portal/dashboard` (the client sends NO query parameters: not `months`, `farmerId` or `collectionCenterId`) | SRS §4.3.4 (TBD-35) | yes (mocked here because no Farmer can log in yet, TBD-20) | Farmer Portal Dashboard (`getDashboard`, `features/portal/dashboard`) |
| `GET /api/v1/portal/inquiries?page&limit` | SRS §4.3.4 | yes (mocked here, TBD-20) | Farmer Portal Inquiries list (`features/portal/inquiries`) |
| `POST /api/v1/inquiries` (body only `{ inquiryText }`) | SRS §4.3.4 | yes (mocked here, TBD-20; no duplicate protection, TBD-36) | Farmer Portal Inquiry form (`InquiryForm`) |
| `GET /api/v1/disbursements/:id` | Built in the backend; read shape TBD-39 | yes (mocked here) | Stage 5 (detail, reload after an unknown outcome) |
| `GET /api/v1/disbursements/:id/history?page&limit` (Admin only) | Built in the backend; SUBSEQUENT heuristic TBD-31 | yes (mocked here) | Stage 5 (audit chain) |
| `POST /api/v1/disbursements/:id/flag` (body `{ reason }`) | Built in the backend (400 bad reason, 409 not flaggable) | yes (mocked here) | Stage 5 (Flag, Admin only) |
| `GET /api/v1/farmers/:farmerId/ledger` (`{ farmerId, balance }`) | **ASSUMED, not in the SRS** | **no** (mocked) | Stage 5 (balance display only) |
| `POST /api/v1/auth/aggregator/login` (body exactly `{ username, password }`) | ADR-0016 / SRS §4.3.4 in the backend repo (TBD-38) | yes (built, not committed unless the owner says so); mocked here (`src/mocks/aggregateMocks.ts`) | Aggregator dashboard (login, `AggregatorLoginPage`) |
| `GET /api/v1/aggregate/volume?from&to&page&limit` | ADR-0016 / SRS §4.3.4 in the backend repo (TBD-38) | yes (built, not committed unless the owner says so); mocked here | Aggregator dashboard (`getVolume`) |
| `GET /api/v1/aggregate/quality?from&to&page&limit` | ADR-0016 / SRS §4.3.4 in the backend repo (TBD-38) | yes (built, not committed unless the owner says so); mocked here | Aggregator dashboard (`getQuality`) |
| `GET /api/v1/aggregate/payouts?from&to&page&limit` | ADR-0016 / SRS §4.3.4 in the backend repo (TBD-38) | yes (built, not committed unless the owner says so); mocked here | Aggregator dashboard (`getPayouts`) |

## Decisions for Stage 3 (decided by the project owner; server side PROPOSED)

- **D1 Idempotency.** The client generates a UUID v4 with `crypto.randomUUID()` (tested v4 fallback on `crypto.getRandomValues`) at the moment the Staff member taps Save, before any network call. It is stored in the queue record and sent unchanged on every attempt for that Intake.
- **D2 Timestamp.** The client captures `new Date().toISOString()` at Save, stores it, and sends it as `X-Recorded-At` on every attempt.
- **Server behaviour the client relies on (PROPOSED, pending SRS edit, backend NOT implemented):**
  - first request: `201` with the record;
  - replay with the same key by the same Collection Center: `200` with the original record, nothing new created;
  - same key with a different body: `409`;
  - missing key: `400`;
  - an implausible `X-Recorded-At` is ignored (server receipt time used), never an error.
- **Retention of keys** on the server: TBD-24. **Timestamp tolerance**: TBD-25. **On-device retention** of the queue: TBD-26.
- **Production CORS must allow both request headers** (`Idempotency-Key`, `X-Recorded-At`) in addition to `Authorization` and `Content-Type`. In dev and in `vite preview` the `/api` proxy makes requests same-origin, so CORS is not exercised there.

## Client constants (TBD-26, `src/features/intake/queue/queueConfig.ts`)

| Constant | Value | Meaning |
|---|---|---|
| `SYNCING_LEASE_MS` | 2 minutes | A record stuck in `syncing` longer than this is treated as `pending` and re-sent with the SAME key. |
| `MAX_SERVER_ERROR_ATTEMPTS` | 5 | 5xx / 408 / 429 replies before a record becomes `failed`. Network errors never count. |
| `SYNCED_RETENTION_MS` | 24 hours | Synced records stay visible in the panel, then are pruned. |

## Assumptions behind the rows

- **Decimal fields** (`volumeLiters`, `lr`, `fatPercent`) are sent as JSON numbers built from the validated decimal string, in one function (`decimalToNumber`). The queue stores the validated STRINGS. The limits (8+2, 4+2 and 3+2 digits) keep each value exactly representable. No arithmetic is done on them.
- **More than 2 decimal places is rejected** by the client. Assumed from the `DECIMAL(x,2)` columns (SRS B.4); the SRS does not state it as a request rule.
- **`POST /api/v1/intakes` success** is assumed to be `2xx` with the created record in `data`, including `nf`, `snf` and `payoutAmount`. Those three are typed `number | string` and shown exactly as received.
- **Error handling is by status only.** 400 (invalid measurement), 404 (Farmer not found or registration incomplete), 403 (center differs), 409 and other 4xx fail the queued record at once with a generic plain-language message (the server's text is never stored). 401 stops the pass without counting an attempt. 408, 429 and 5xx count an attempt (5 then `failed`). A network error stops the pass and never counts.
- **A 2xx whose body cannot be read** is treated as "the Intake was created": the record becomes `synced` and is never retried.
- **Farmer cache** pages `GET /api/v1/farmers` with `limit=100`, `sort=createdAt`, `order=asc` (new registrations land at the end, so paging stays stable), up to 200 pages. The server answers 400 "Invalid request" to `sort=mobileNumber` because mobile numbers are encrypted (ADR-0015 D1; TBD-37 is open). The `search` parameter is an EXACT mobile-number match (max 20 characters; spaces, hyphens, a leading `+` and the 07XXXXXXXX / 947XXXXXXXX forms are normalised by the server), so the Farmers page asks for the full number and the Intake, Disbursement and Inquiry lookups search the cache on the device instead (digits contained in the number, sorted by mobile number on the client). Hitting the cap fails the refresh (the old cache is kept) instead of storing a partial list.
- **Farmer IDs** are 36-character system IDs and are never shown. Farmers are identified by mobile number. The queue keeps only the last 4 digits of the mobile number, for display.

## Stage 4 assumptions

- **Staff vs Admin (TBD-07, open).** The backend lets Staff and Admin do every Farmer action and the read routes. ONLY creating a Collection Center and creating a Staff/Admin account are Admin-only (ADR-0006 D5). The UI mirrors that. The Inquiry reply is shown to Admins only because SRS PORTAL.7/.8 say "Admin"; its backend does not exist yet, so this is an assumption. Hiding controls is UX only: every action handles a 403.
- **Inquiry list (ASSUMED, not in the SRS).** `GET /api/v1/inquiries?page&limit`, scoped by the center of the caller (from the JWT), newest first. Items: `inquiryId, farmerId, collectionCenterId, inquiryText, submissionTimestamp, status, replyText, replyTimestamp` (`replyText` and `replyTimestamp` are null until replied), `meta` per the envelope. The client sends ONLY `page` and `limit` (Invariant 8) and renders exactly what comes back.
- **Inquiry status (TBD-17, open).** No status values are invented. "Replied" when `replyText` is present, otherwise "Open", derived on the client. The `status` text from the server is never used for logic.
- **Bank account format (TBD-16, open).** Only the documented limits are enforced: bank name and holder at most 100 characters, account number at most 50 characters and 150 UTF-8 bytes. Lengths use `String.length` to mirror the Java size checks, so the byte limit is implied by the character limit; it stays as documented.
- **TBD-18 (open).** A Collection Center created through the API is not visible to its creator and has no Admin until the operator runs the bootstrap. The UI says so after creating one.
- **Password policy (TBD-23, open).** The 8-character minimum and the 72-byte maximum are assumptions of the backend. The client enforces only those two.
- **Consent time (PDPA.2).** The consent timestamp comes only from the server response. The client never sends any time with a consent call.
- **Account numbers.** The full number is never returned. The client shows only `maskedAccountNumber`, clears the number from the form after every submit attempt (the other bank fields are cleared on success), and never stores it (IndexedDB, localStorage, drafts, URL).
- **Online only.** Registering Farmers, consent, bank details, phone type, contact details, Collection Center and Staff/Admin account creation, and Inquiry replies are online only. Offline, the notice shows and write controls are disabled while loaded data stays visible. Only Intakes work offline (REQ-NF-RELY-5.1).
- **Request timeout.** Every request is aborted after 30 s (`DEFAULT_REQUEST_TIMEOUT_MS`) and reported as a network error. A queued Intake send uses `SEND_TIMEOUT_MS` (30 s, below the 2 minute lease). A timeout after the server committed is safe because every retry reuses the Idempotency-Key.

## Stage 5 assumptions (Disbursements)

All calls live in `src/api/disbursementsApi.ts`: the Disbursement calls match the built backend (read shapes TBD-39). Only the Ledger balance read is still an assumption.

- **No ledger arithmetic in the client (REQ-FUNC-LEDGER.3/.4, Invariants 4 and 10).** Amounts and balances are shown exactly as received (`number | string`, rendered with `String(value)`): no rounding, no reformatting, no currency symbol (the SRS names no currency for Disbursements). The over-balance case is the server's 409 ("Disbursement amount exceeds available Ledger balance"), shown as received. The one place the typed amount string becomes a JSON number is `toDisbursementRequest` (at most 13 + 2 digits, property-tested for no precision loss). `src/features/disbursements/ledgerDiscipline.REQ-FUNC-LEDGER.3.test.ts` fails if any numeric operation on an amount or balance appears in `src/features/disbursements` or `src/api`.
- **LactoLedger never moves money (Invariant 10).** The form says so. A Disbursement is a record of a payment already made.
- **List (built in the backend; read contract TBD-39).** `GET /api/v1/disbursements?page&limit&status&farmerId`, scoped by the caller's center from the JWT, newest first. The client never sends a center id. Reads return the record plus `disputeReason, reversalOfDisbursementId, reversedByDisbursementId, createdAt`. `createdAt` is UTC with NO zone suffix (read with `toUtcIso`). WRITE responses are smaller: `disbursementId, farmerId, initiatingStaffId, method, amount, date, frequencyContext, status` (a Reversal adds `reversalOfDisbursementId`; no `disputeReason`, no `createdAt`). The view merges a write response over the known record and clears the merge when a later list load succeeds.
- **Detail (TBD-39).** `GET /api/v1/disbursements/:id`. The detail panel reads it on open and whenever the view reports a record change, and prefers it over the known copy. 404 shows "not found".
- **History (Admin only).** `GET /api/v1/disbursements/:id/history?page&limit` (Staff 403, limit at most 100). Entries have `role` ORIGINAL, REVERSAL or SUBSEQUENT_DISBURSEMENT plus the write fields, `disputeReason` and `reversalOfDisbursementId`. A Reversal id resolves to its original. SUBSEQUENT_DISBURSEMENT is a heuristic (same Farmer, non-Reversal, created at or after the Reversal, TBD-31): the UI says they are matched by Farmer and date only and may be unrelated. Staff, or a failed history call, get the chain from the record's own fields.
- **Flag.** `POST /api/v1/disbursements/:id/flag`, body `{ reason }` (required, at most 500 characters). It moves a CONFIRMED record to DISPUTED and returns the write fields. 400 = bad reason; 409 = not flaggable (the UI re-reads the record).
- **Refusal codes.** Proof upload: 400 bad or oversize file; 409 not awaiting proof OR balance too low (the UI re-reads: CONFIRMED is success, still INITIATED shows the server message); 413 only from a proxy. Reversal: 400 bad reason or file, or not flagged; 409 already reversed.
- **Balance (ASSUMED).** `GET /api/v1/farmers/:farmerId/ledger` returns `{ farmerId, balance }`. Display only. On 404, 403 or a network error the form shows "Balance not available" and carries on.
- **DISPUTED and FLAGGED.** The enum has both. The UI treats them as one "under dispute" state (same actions) and shows the word the server sent.
- **Roles (TBD-07, OPEN).** Create, upload proof, flag and Reversal are Admin only (DISB.1/.6/.7 and the SRS 403 text). Staff see the list and details read-only. UX only: every action also handles a 403.
- **Reversal approval (TBD-03).** Self-approved by the same Admin (DISB.8, currently adopted). There is no second approver UI.
- **Reversal record.** A Reversal Disbursement is assumed to be CONFIRMED on creation (it carries `reversalOfDisbursementId`), and a record with `reversalOfDisbursementId` cannot itself be flagged. The original keeps its status; the UI hides the Reversal action once a Reversal for it is known.
- **Correcting Disbursement.** A correcting (new) Disbursement is NOT linked to the Reversal by the schema. The Admin audit chain lists "Later Disbursement" items from the history heuristic (TBD-31), and "Show this Farmer's history" (`?farmer=`) lists the Farmer's records by date.
- **Cadence (DISB.11).** RESOLVED: the source is `disbursementFrequency` (WEEKLY or MONTHLY) on `GET /api/v1/collection-centers`. The form shows it locked and sends it as `frequencyContext`; a missing or unknown value blocks the save. A 400 may mean a cadence mismatch, so the form re-reads the cadence (never the error message). The default MONTHLY remains TBD-28.
- **Date.** `YYYY-MM-DD`, defaulting to the device's LOCAL calendar date (not the UTC date, which is wrong in Sri Lanka between 00:00 and 05:30). There is no future-date or age rule because the SRS has none.
- **Online only.** No offline queue for Disbursements or Proof of Payment. Offline, the notice shows, actions are disabled and loaded data stays visible.
- **Upload limits.** The backend limit is 5 MB (TBD-29, still open for the owner to confirm in the SRS). The client uses ONE constant, `PROOF_MAX_BYTES` = 5 MB (`src/features/disbursements/proofFile.ts`). The backend answers 400 for an oversize file; a 413 can only come from the reverse proxy and still shows "File too large". Allowed types: PDF, JPEG, PNG, checked by declared type or extension AND the first bytes. Uploads use `UPLOAD_TIMEOUT_MS` = 120 s (`src/config/timeouts.ts`).
- **Unknown outcome protocol.** `classifyWriteError` (`src/features/shared/writeOutcome.ts`) sorts a failed write into `rejected` (4xx except 401), `unauthorized` (401) or `unknown` (network error, timeout, 5xx, unreadable reply). After `unknown` on a NON-idempotent write (Inquiry reply, Flag, Proof of Payment) the UI reloads the server state and tells the Admin to check before trying again; Proof of Payment never offers a blind retry.
- **Idempotency.** `Idempotency-Key` (UUID v4, `generateIdempotencyKey`) on `POST /api/v1/disbursements` (create: replay returns the original, same key with a different body 409, missing key 400, as in the mock) and on `POST /api/v1/disbursements/:id/reversal`. The backend IGNORES the key on a Reversal: a repeat after success is 409 "already reversed", not a replay. The client still sends it; the Reversal form handles the 409 by re-reading the record and showing "A Reversal already exists for this Disbursement." when the record is reversed.
- **Proof of Payment files are financial data (PDPA.1/.4).** Never persisted client-side (no IndexedDB, localStorage or cache), never logged, the preview is an object URL revoked on replace and unmount, file names are never logged or put in URLs.
- **Mocks.** `GET /farmers/:id/ledger` returns a fixed constant. The mock NEVER computes or compares a balance: amount `999999` triggers the 409, amount `888888` saves the record and then drops the connection (retry with the same key returns it), and `db.dropNextResponse` does the same for the next create or Reversal in tests. A second Reversal for the same original returns 400. Multipart in tests: under Vitest's jsdom, `File`, `Blob` and `FormData` are replaced by Node's classes in `src/test/setup.ts` (jsdom's File arrives empty in undici's `fetch`, and undici's multipart parser rejects it); see the comment there.

## Aggregator assumptions (REQ-FUNC-AUTH.4, TBD-38 OPEN)

- **In-memory session.** The Aggregator token lives in `src/auth/aggregatorSession.ts` only: no localStorage, sessionStorage, IndexedDB or cookie. A page reload needs a new sign-in. It is separate from the Staff `tokenStore` and the portal session, with no fall-back between them.
- **Routes not in SRS §4.1.** `/aggregator/login` and the `/aggregator` redirect to `/aggregator/dashboard` are not listed in the SRS §4.1 route table (only `/aggregator/dashboard` is); they were added like `/portal`.
- **Query parameters.** Only `from`, `to` (ISO `yyyy-MM-dd`, UTC days, inclusive), `page` and `limit`. The backend answers 400 to any other or repeated parameter, so the client builds the query from those four values only and never sends `farmerId` or `collectionCenterId`. With no `from`/`to` the backend uses the current UTC month.
- **One page, three calls.** The three calls use the same `page` and `limit`. The backend sorts every route by name then id, so the rows of the three responses line up; the dashboard joins them by `collectionCenterId` with no arithmetic. Totals and overall averages cover ALL Collection Centers, only `centers[]` is paged.
- **Decimals shown exactly as received.** No K/M abbreviation, no rounding, no currency symbol (consistent with open question #20), no sums or differences (earned, paid and reversed are never netted). Averages may be `null` (no Intakes) and are shown as "no data", never as 0.
- **Ids never shown.** `collectionCenterId` is only a React key and the join key.
- **Decimals arrive as JSON numbers** (confirmed by the backend's real responses): 43.50 arrives as 43.5, 0.00 as 0, 4.00 as 4. They are shown padded to two places by TEXT operations only (`src/features/aggregator/decimalText.ts`: no `Number()`, no rounding, no `toFixed`, no `Intl`). The types still accept a string. The mocks and the stub API send JSON numbers too.
- **Mocks.** The totals in `src/mocks/aggregateMocks.ts` are written by hand (the mock never sums); a test checks them against the rows with exact decimals. A request with `from` before 2020-01-01 returns all zeros and null averages (empty state). `db.dropNextResponse` and `db.failNextAggregate` inject failures. Only one of `from`/`to` given: the mock fills the other with the current UTC month boundary (the backend behaviour is not specified here).

### Aggregator dashboard UI decisions (REQ-FUNC-AUTH.4)

- **Period presets** (`periodPresets.ts`, UTC calendar days): "This month" sends NO `from`/`to` (the backend default); "Last month" and "Last 3 months (including this month)" send `from` and `to` as `yyyy-MM-dd`. No custom range. The resolved period shown on screen is the one in the RESPONSE (`data.period`), written with a fixed month-name array (no `Intl`).
- **Same `page` and `limit` on all three calls**, default page size 20 (page sizes 20, 50 and 100, all within the backend's 1 to 100). The page resets to 1 when the period or the page size changes.
- **Join by id.** The three answers are joined by `collectionCenterId` in the volume order. If the ids, their order or `total`/`page`/`limit` differ, nothing is shown mixed: the view says "The figures could not be matched. Please try again."
- **No region grouping.** Region is a plain column. Grouping by region would need client sums, which the client never does; it would need a backend endpoint.
- **No K/M abbreviations and no currency symbol** (open question #20). Averages that are `null` show an en dash with the hidden text "No Intakes in this period".
- **The client never adds, averages, compares or sorts.** The only value-to-number conversion is `barScale.ts` (bar widths, never rendered as text). The "no milk recorded" message is decided from the response's whole-period `totalVolumeLiters` through `scaleBars`, not from the current page's rows only.
- **Read-only UI.** The only controls on the page are the Period select, the Pagination buttons and Per page select, and "Try again" in the error state (the shell adds Sign out). No form, text input, link, row click, export or refresh.

## Open contract questions

Everything still open, across all stages, is consolidated for the owner in `docs/open-contract-questions.md`. The short history:

Decided (proposed, pending SRS edit):

1. Idempotency-Key: client UUID v4 per Intake, see D1.
2. Intake timestamp for queued Intakes: `X-Recorded-At` captured at Save, see D2.

Still open:

3. **2xx body shape of `POST /api/v1/intakes`**: which fields exist besides `nf`, `snf` and `payoutAmount`?
4. **Decimal wire format**: are `nf`, `snf` and `payoutAmount` returned as JSON numbers or strings, and are request decimals accepted as numbers (assumed) or must they be strings?
