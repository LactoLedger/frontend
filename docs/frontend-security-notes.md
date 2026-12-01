# Frontend security notes

Written at the end of Stage 5. This is an engineering note, not a compliance statement: nothing here claims legal compliance (PDPA or otherwise). Anything that could not be verified is marked **UNVERIFIED**.

## 1. Result of the security pass (Stage 5)

| Check | Result |
|---|---|
| `console.*` calls | None in app code (only tests spy on `console`). No token, request body, file content, file name or PII is logged anywhere |
| Tokens or PII in URLs | One known exception (below). List URLs carry only `page`, `limit`, `status`, `farmer` (a system ID, never a mobile number), `d` (a record ID), `search` (Farmers list only: since the server search is an exact match, this is now a FULL mobile number typed by Staff, so a mobile number can now appear in the URL and in browser history. Open decision: keep it in the URL (refresh and Back keep the place) or hold it in page state only.). File names are never put in a URL (tested) |
| `localStorage` / `sessionStorage` | Not used by app code. `tokenStore.ts` mentions localStorage only in a comment. Tests assert nothing is written there while a Proof of Payment is uploaded |
| `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write` | None |
| Mock code in production | `src/mocks` is loaded only through a dynamic import behind `import.meta.env.DEV && VITE_USE_MOCKS === 'true'`. `scripts/check-dist.mjs` (part of `npm run verify`) fails if `dist` contains `mockServiceWorker`, MSW code, mock data or `VITE_USE_MOCKS`, or if the Service Worker precaches a mock file. **Finding fixed in Stage 5:** before it, `public/mockServiceWorker.js` was copied into `dist/` (only excluded from the precache). A small Vite plugin in `vite.config.ts` now deletes it from every production build |
| `npm audit` | 0 vulnerabilities at the time of writing (no `--force` was used). Re-run before each release |
| Third-party origins | None. System fonts only, no CDN, no analytics, no web fonts. The only network target is the API |

## 2. Token storage trade-off

The Staff/Admin Bearer token is stored in IndexedDB (`lactoledger-auth`, record `session`, with `role` and `expiresAt`), plus the own Collection Center (`center`). IndexedDB is used because the Service Worker must send the token during Background Sync and cannot read memory or localStorage. The cost: any script that runs in the app's origin can read the token (the same exposure as localStorage). An HttpOnly cookie would avoid that but needs a backend change (CSRF protection, same-site API) and would not work for the Service Worker the same way. The storage is behind one file (`src/auth/tokenStore.ts`) so it can be swapped.

## 3. What an XSS bug could reach

If an attacker ran script in the app's origin, they could:

- read the Bearer token, role and expiry (`lactoledger-auth`) and use the API as that user until the token expires (the session length comes from the server, TBD-06);
- read the cached Farmer list (`lactoledger-farmers`: Farmer ID, full mobile number, registration flag, for the user's own Collection Center only);
- read queued and recently synced Intakes (`lactoledger-queue`: Farmer ID, last 4 digits of the mobile number, Intake measurements, idempotency key, recorded-at time, and for synced records the server's `nf`, `snf` and `payoutAmount`);
- read whatever the open page shows (Disbursements, amounts, balances, Inquiries) and perform any action the logged-in user may perform, including recording a Disbursement or a Reversal;
- read a Proof of Payment or justification file while it is in memory for an upload (files are never written to storage).

They could NOT read a full bank account number (the server never returns one after saving, and the client clears the field after every submit and never stores it), and the Service Worker never caches API responses.

Defences in the code: no `dangerouslySetInnerHTML`, no `eval`, all text rendered through React, bodies built field by field from validated values, no third-party scripts. The main remaining defence is a strict Content-Security-Policy (next section).

## 4. Production headers (Caddy)

The headers below are now set in `docker/lactoledger-web.caddy`. The CSP is still Report-Only (plus an enforced `frame-ancestors 'none'`) and UNVERIFIED in a real browser.

Derived from what the built app actually loads (`dist/index.html`, the manifest and `sw.js`): one module script and one stylesheet from the same origin, a manifest, icons, a same-origin Service Worker, `fetch` calls to the API, and `blob:` URLs for the Proof of Payment image preview. There are no inline scripts and no inline `<style>` blocks in `dist/index.html`, and no `style=` props in the source.

```
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self';
  img-src 'self' blob:;
  font-src 'self';
  connect-src 'self' https://api.example.org;
  manifest-src 'self';
  worker-src 'self';
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none'
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Cross-Origin-Opener-Policy: same-origin
Permissions-Policy: geolocation=(), microphone=(), payment=()
```

- Production is same origin (Caddy proxies `/api`), so the snippet uses `connect-src 'self'` only. `https://api.example.org` above is an example for a separate API origin.
- **UNVERIFIED:** the policy has not been enforced against the running app in a real browser. Deploy it first as `Content-Security-Policy-Report-Only` and read the reports before enforcing. In particular check: React setting inline styles through the DOM (allowed by CSP when done through CSSOM, blocked when done through the `style` attribute: no `style=` props exist in the source, but this was not checked in a browser), the Workbox Service Worker, and `blob:` previews.
- **UNVERIFIED:** `Permissions-Policy` does not list `camera`. "Take a photo" uses `<input type="file" capture>`, which opens the phone's camera app and does not call `getUserMedia`; whether any browser asks for a camera permission in this flow was not verified on a device.
- Caching of the static files: `Cache-Control: no-cache` for `/index.html`, `/sw.js` and `/manifest.webmanifest` (so an update is noticed), `Cache-Control: public, max-age=31536000, immutable` for `/assets/*` (hashed file names). Serve `/sw.js` from the site root with a JavaScript MIME type.
- The API should send `Cache-Control: no-store` on every authenticated response (backend).
- CORS (backend): allow the app origin and the request headers `Authorization`, `Content-Type`, `Idempotency-Key` and `X-Recorded-At`. In dev and in `vite preview` the `/api` proxy makes requests same-origin, so this is not exercised there.
- Upload limits (backend and proxy): raise Spring's multipart limits and the Caddy request body limit (set by infrastructure) to at least the client limit, and make sure the proxy timeouts allow the 120 s `UPLOAD_TIMEOUT_MS`. The client now allows 5 MB (`PROOF_MAX_BYTES`), matching the backend limit. The backend answers 400 for an oversize file; 413 can only come from the proxy. Confirming 5 MB in the SRS is TBD-29 and stays open.

## 5. What logout (and expiry, and a 401) clears

`AuthProvider.endSession` clears the in-memory session, then `tokenStore.clearAuth()` (the `session` and `center` records), then runs the registered session-end cleanups: the Farmer cache is cleared (`farmerCache.clear()`, after an epoch bump so an in-flight refresh cannot write afterwards). A failing cleanup never blocks logout. Disbursement data, Inquiry data and Proof of Payment files live in memory only, so they disappear when the view unmounts.

## 6. What stays on the device after logout

- **The offline Intake queue** (`lactoledger-queue`) survives logout and session expiry on purpose, so no Intake is lost (REQ-NF-RELY-5.2). It holds the Collection Center ID, Farmer ID, the last 4 digits of the mobile number, the measurements, the idempotency key and the recorded-at time. How long it may stay is TBD-26 (OPEN): synced records are pruned after 24 hours, `pending` and `failed` ones stay until sent or discarded by the user. On a shared device this is personal data that outlives the session: decide a policy before real use.
- The app shell in the Service Worker precache (public files only: scripts, CSS, icons, manifest).
- No Proof of Payment file, no balance, no Disbursement, no Inquiry, no token and no mobile number list remains.

## 7. Service Worker caching rules

- `precacheAndRoute(self.__WB_MANIFEST)`: only the built static files (14 entries at the time of writing; `npm run verify` prints the count and fails if a mock file is listed).
- A navigation route serves `index.html` for page loads (so `/intake/new` opens offline) and explicitly **denies `/api/`**.
- **No runtime caching of API responses at all**: stale or authorised data must never come from a cache. Offline reads show only what is already on screen.
- Update strategy `prompt`: a banner asks before a new version takes over, so half-typed entries are never lost to an automatic reload.
- The Service Worker reads the Bearer token from IndexedDB for Background Sync of queued Intakes; it never touches Disbursements (Disbursement actions are online only).

## 8. Limited mode (offline grace after the session expired)

Stage 6, REQ-FUNC-AUTH.5. This is a trade-off, not a compliance claim. No legal or standards compliance is claimed here (TBD-12 and the data-protection questions are OPEN).

- **What it is.** For `OFFLINE_GRACE_MS` (12 hours, an ASSUMPTION in `src/config/session.ts`, related to TBD-06) after `expiresAt`, an expired session is kept while the browser is offline. Staff can record Intakes for the Collection Center that was cached at sign-in. The expired token stays in the auth store, but no request carries it: the sync engine refuses an expired session, so nothing is sent, and the Farmer cache is not refreshed.
- **The risk.** A person with physical access to the unlocked device can queue Intakes for the cached Collection Center without a valid token. They cannot read anything from the server, and they cannot send anything: sending needs a successful sign-in of an account of that same Collection Center (the queue holds an Intake for another center instead of sending it). Fake Intakes could still be queued by someone holding the device, and would be sent by the next person who signs in unless they Discard them in "Saved Intakes".
- **What they can read on the device.** The cached Farmer list (mobile numbers) stays on the device during limited mode, because the Staff member needs it to pick a Farmer offline. It is cleared when the session ends (grace window over, "Sign in to send", logout).
- **Attribution.** Queued Intakes carry no staff identity; the backend records whoever signs in to send them. This is flagged for the owner in `docs/open-contract-questions.md` (G3).
- **Limits.** The window ends at `expiresAt + OFFLINE_GRACE_MS` (a second timer ends the session) and an online expiry ends the session at once. Any 401 never ends a limited session by itself; "Sign in to send" does. The route guard allows only `/intake/new` while limited, which is UX only: the backend decides.
- **Mitigations to decide.** A backend token lifetime of at least one collection shift (so grace mode is rare), a shorter window, and a device lock or app PIN (not built).

## 9. Farmer Portal token storage

Decision D1: the Farmer Portal JWT is kept in memory only (`src/auth/portalSession.ts`, a module-level store). It is cleared on sign-out, on expiry (the timer at `expiresAt`), on a 401 and on any page reload. No localStorage, sessionStorage, IndexedDB or cookie is used, and the Staff `tokenStore`, the Intake queue and the Service Worker are not touched.

- **Why.** The token lifetime is short (TBD-06, 60 minutes placeholder), the Service Worker does not need the token (no offline portal work), and nothing should stay on the Farmer's phone, which may be shared.
- **What an XSS bug could reach.** Script running in the page could read the module-level token while the page is open, and call the portal API as that Farmer until the token expires. Nothing is left behind after a reload, so a stolen device or a later visitor finds no token. The mitigations are the same as in section 3 (no `dangerouslySetInnerHTML`, no `eval`, CSP).
- **What a reload costs.** A Farmer who reloads or closes the tab signs in again.
- **Why not an httpOnly cookie.** It would hide the token from script, but it needs backend work (cookie issue, CORS with credentials, CSRF protection) that does not exist. Revisit if the backend adds it.
- No password or mobile number is stored or logged; the mobile number is never in a URL.

Farmer Portal data (receipts, Inquiries and replies) is never stored on the device: no localStorage, sessionStorage, IndexedDB, cookie or cache, and the Service Worker does not cache portal responses.

## 10. What the Farmer Portal e2e proved, and what it did not

Proved in real Chromium (project `portal`, MSW mocks): the portal token exists only in memory (after sign-in nothing containing it is in localStorage, sessionStorage, cookies or any IndexedDB database; a reload signs out); every portal request carries the portal token and no request carries a Farmer or Collection Center id; the portal console output never contains a token, a mobile number or other demo values (the automatic console check, with the Farmer demo values added to the sensitive list); a Staff session cannot open a portal route and a portal session cannot open a Staff route.

Not proved: a real XSS review of the code, a real Content-Security-Policy run (the e2e runs the dev server, whose headers are not the production headers), anything against the real backend (no Farmer can log in yet, TBD-20), and the behaviour of a real phone browser.

## 11. Aggregator Management token storage

The Aggregator Management JWT is kept in memory only (`src/auth/aggregatorSession.ts`, a module-level store), like the Farmer Portal token (section 9). It is cleared on sign-out, on expiry (the timer at the server's `expiresAt`, never a hardcoded lifetime, TBD-06), on a 401 and on any page reload. No localStorage, sessionStorage, IndexedDB or cookie is used.

- **Separate session, no fall-back.** `aggregatorRequest` (`src/api/aggregatorApi.ts`) takes the token from the aggregator session only. With no aggregator token it sends nothing and rejects with a 401; it never uses the Staff or portal token. A 401 ends the aggregator session only. The provider never reads or writes the Staff `AuthProvider`, `tokenStore` or the portal session.
- **Cost.** A reload needs a new sign-in. Accepted: the figures are business-sensitive and nothing should remain on a shared device.
- **UX-only role checks.** `isAggregatorRole` and `RequireAggregatorSession` only choose which screen to show; a response with any other role is rejected at login and nothing is kept. The backend enforces authorization on every request (an Aggregator token gets 403 on every non-aggregate route).
- **No caching.** The Service Worker registers no runtime route and the precache holds static assets only, so `/api/v1/aggregate/*` is never served from a cache (`src/sw.REQ-FUNC-AUTH.4.test.ts`).
- **Read-only.** The aggregator API module exports three GET functions; a discipline test fails on any other HTTP method.
