# Boostora — Stage 41: Missing features added

## What was added
1. **Public advertiser API (`/api/v1`)** with API keys. Eight endpoints from section 12 of the feature list: `GET /balance`, `GET /service/list`, `GET /order/list`, `GET /get/order?id=`, `GET /search/order?q=`, `POST /create/post`, `POST /update/order` (PAUSE, RESUME, CANCEL, STOP), `POST /increase/audience`.
   - Keys look like `bst_…`, are shown once, and only a SHA-256 hash is stored. Max 5 active keys per advertiser. Creating a key asks for the account password again. Revoking takes effect at once.
   - Only ACTIVE advertiser accounts can use a key. 120 requests/minute per key plus an IP limit. A key does nothing outside `/api/v1` (the normal sign-in check rejects it everywhere else).
   - The order endpoints do **not** re-implement any money logic. After the key and input are checked, the request is handed to the same campaign routes the website uses (server-side pricing, wallet hold, idempotency key, refunds, audit). Responses use the same `{ success, message, data }` envelope.
   - Advertiser screen: **Profile → API access** (create, revoke, endpoint reference).
2. **Financial reports (admin).** `/api/admin/reports/{revenue,deposits,withdrawals,transactions}` as CSV (or `format=json`), by UTC date range up to 366 days, capped at 50,000 rows. CSV cells are protected against spreadsheet formula injection. Bank details are never included. Each export is written to the audit log. Admin screen: **Money → Reports**. The revenue report uses the same definition as the existing analytics screen (delivered work: advertiser value minus earner rewards; an operating figure, not an accounting statement).
3. **Terms acceptance is stored.** New accounts record `termsAcceptedAt` and `termsVersion` (`lib/terms.ts`, currently `2026-12`; change it when the Terms change). Accounts created before this stage have no record.

## Database change (additive only)
`User.termsAcceptedAt`, `User.termsVersion`, and a new `ApiKey` table. A fresh database gets them from `prisma migrate dev`. For an existing database run `boostora-api/prisma/manual/stage41_missing_features.sql`. Rollback is in the first lines of that file.

## Files
New: `lib/api-keys.ts`, `lib/report-rules.ts`, `lib/terms.ts`, `middleware/api-key.ts`, `routes/api-keys.routes.ts`, `routes/public-api.routes.ts`, `routes/admin-reports.routes.ts`, tests `api-keys.test.ts`, `report-rules.test.ts`, the SQL file, web pages `advertiser/api-access`, `admin/reports`.
Modified: `prisma/schema.prisma`, `server.ts`, `middleware/auth.ts` (one early return for requests already authenticated by an API key), `routes/auth.routes.ts`; web `lib/api.ts` (file download helper), `lib/advertiser-api.ts`, `lib/admin-api.ts`, `lib/nav.ts`, `advertiser/profile/page.tsx`.

## Checks executed
| Check | Result |
|---|---|
| New unit tests (api-keys 5, report-rules 9) on a minimal stand-in runner | 14 of 14 passed |
| Existing web↔API contract test and navigation tests, same runner | 15 of 15 passed (it caught two false alarms in my first draft, fixed) |
| Syntax parse of every touched backend and frontend file | Passed |
| Prisma generate/migrate, backend and web typecheck, build, real Vitest, any request against a running server or database | **Not run** (no registry or PostgreSQL in the build environment) |

## Known limitations
- The `/api/v1` order endpoints re-use the campaign router by rewriting the request URL, which relies on Express 4 (`express ^4.21`, as installed by `package.json`). Do not upgrade to Express 5 without re-testing them.
- Revenue report excludes refunds of delivered work, hand-made tasks, referral commissions and withdrawal fees.
- Existing accounts have no recorded Terms acceptance; ask them to re-accept on next sign-in if you need this.
- API keys are not scoped (a key can do everything the advertiser's API can). Per-key scopes would be a later change.
- Stage 25A (install, migrate, typecheck, build, full tests, browser walkthrough) is still outstanding and now also covers this stage.
