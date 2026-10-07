# API assumptions

One row per endpoint the frontend calls. Later stages append rows. "Implemented" means implemented in the backend repo.

| Endpoint | Source | Implemented in backend | Used by |
|---|---|---|---|
| `POST /api/v1/auth/staff/login` | SRS §4.3, ADR-0004 | yes | Stage 1 (Login) |
| `GET /api/v1/collection-centers` | SRS §4.3.4 | yes | Stage 1 (own Collection Center in the shell) |
| `GET /api/v1/farmers` | SRS §4.3.4 | yes | Stage 2 (Farmer cache and lookup) |
| `POST /api/v1/intakes` | SRS §4.3.4 (Epic 5) | **no** (mocked in `src/mocks/handlers.ts`) | Stage 2 (online submit); Stage 3 (queue) |

## Assumptions behind the rows

- **Decimal fields** (`volumeLiters`, `lr`, `fatPercent`) are sent as JSON numbers built from the validated decimal string in `toIntakeRequest`. The validated limits (8+2, 4+2 and 3+2 digits) keep each value exactly representable. No arithmetic is done on them.
- **More than 2 decimal places is rejected** by the client. This is assumed from the `DECIMAL(x,2)` columns (SRS B.4). The SRS does not state it as a request rule.
- **Digit limits** (8 integer digits for volume, 4 for LR, 3 for Fat %) come from SRS B.4 (10, 6 and 5 digits including 2 decimals).
- **`POST /api/v1/intakes` success** is assumed to be `201` with the created record in `data`, including `nf`, `snf` and `payoutAmount`. Those three are typed `number | string` and shown exactly as received. Other fields are optional.
- **`POST /api/v1/intakes` errors** are driven by status only: 400 invalid measurement, 404 Farmer not found or registration incomplete, 401, 403 (center differs from `collectionCenterId`). The client reads only the `error` string, and tolerates the older two-field body.
- **A 2xx whose body cannot be read** is treated as "the Intake was created" (never a failure, never a resubmit prompt).
- **No `Idempotency-Key` header and no timestamp field** are sent. Both are undecided (see below). The only place to add them is `submitIntake` in `src/features/intake/intakeSubmitter.ts`.
- **Farmer cache** pages `GET /api/v1/farmers` with `limit=100`, `sort=mobileNumber`, `order=asc`, up to 200 pages. Hitting the cap fails the refresh (the old cache is kept) instead of storing a partial list.
- **Farmer IDs** are 36-character system IDs and are never shown. Farmers are identified by mobile number.

## Open contract questions for Stage 3

1. **Idempotency-Key**: does `POST /api/v1/intakes` accept one, who generates it (client UUID per queued Intake?), and how long does the server remember it?
2. **Intake timestamp for queued Intakes**: should a queued Intake carry the time it was recorded on the device, or does the server stamp it on receipt? This affects ordering and the Ledger.
3. **2xx body shape of `POST /api/v1/intakes`**: which fields exist besides `nf`, `snf` and `payoutAmount`, and is a replayed (idempotent) request answered with `200` or `201`?
4. **Decimal wire format**: are `nf`, `snf` and `payoutAmount` returned as JSON numbers or strings, and are request decimals accepted as numbers (assumed) or must they be strings?
