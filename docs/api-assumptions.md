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

## Open contract questions

Decided (proposed, pending SRS edit):

1. Idempotency-Key: client UUID v4 per Intake, see D1.
2. Intake timestamp for queued Intakes: `X-Recorded-At` captured at Save, see D2.

Still open:

3. **2xx body shape of `POST /api/v1/intakes`**: which fields exist besides `nf`, `snf` and `payoutAmount`?
4. **Decimal wire format**: are `nf`, `snf` and `payoutAmount` returned as JSON numbers or strings, and are request decimals accepted as numbers (assumed) or must they be strings?
