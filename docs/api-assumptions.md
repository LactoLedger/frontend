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
| `GET /api/v1/farmers` (page, limit, search, sort, order) | SRS §4.3.4 | yes | Stage 2 (cache), Stage 4 (list) |
| `GET /api/v1/farmers/:id` | SRS §4.3.4 | yes | Stage 4 (Farmer detail) |
| `POST /api/v1/collection-centers` | SRS §4.3.4 | yes (Admin only) | Stage 4 |
| `GET /api/v1/collection-centers`, `GET /api/v1/collection-centers/:id` | SRS §4.3.4 | yes (own center only) | Stage 1, Stage 4 |
| `GET /api/v1/collection-centers/:id/staff` | SRS §4.3.4 | yes (own center only) | Stage 4 (Staff/Admin list) |
| `POST /api/v1/collection-centers/:id/staff` | SRS §4.3.4 | yes (Admin only, own center only) | Stage 4 (Create Staff/Admin account) |
| `PUT /api/v1/inquiries/:id/reply` | SRS §4.3.4 (body `{ replyText }`; 404 for an unknown id is assumed) | **no** (mocked) | Stage 4 (Inquiry reply, Admin only) |
| `GET /api/v1/inquiries?page&limit` | **ASSUMED, not in the SRS**; the query service `InquiryQueryService.list` exists, the controller is not built | **no** (mocked) | Stage 4 (Inquiry inbox) |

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
- **Farmer cache** pages `GET /api/v1/farmers` with `limit=100`, `sort=mobileNumber`, `order=asc`, up to 200 pages. Hitting the cap fails the refresh (the old cache is kept) instead of storing a partial list.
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

## Open contract questions

Decided (proposed, pending SRS edit):

1. Idempotency-Key: client UUID v4 per Intake, see D1.
2. Intake timestamp for queued Intakes: `X-Recorded-At` captured at Save, see D2.

Still open:

3. **2xx body shape of `POST /api/v1/intakes`**: which fields exist besides `nf`, `snf` and `payoutAmount`?
4. **Decimal wire format**: are `nf`, `snf` and `payoutAmount` returned as JSON numbers or strings, and are request decimals accepted as numbers (assumed) or must they be strings?
