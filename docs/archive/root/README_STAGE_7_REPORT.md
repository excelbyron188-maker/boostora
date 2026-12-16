# Boostora — Stage 7 implementation report
Date: 2026-12-14

## Correct Stage 7 scope
The repository's `boostora-api/STAGE_7_SCOPE.md` defines Stage 7 as **Wallet, Withdrawals & Financial Logic**. This stage is not the advertiser campaign marketplace. Existing campaign/task functionality remains unchanged.

## Existing functionality preserved
The supplied Stage 6 archive already contained wallet summaries and ledger history, bank account verification through Korapay, encrypted bank-account storage, withdrawal reservations, admin withdrawal review, Korapay payout initiation/reconciliation/webhooks, manual advertiser deposits, and admin financial summaries. These existing features were retained.

## Changes made in this Stage 7 pass

### 1. Safe wallet arithmetic and monetary limits
- Added `src/lib/financial-rules.ts` as a pure financial calculation module.
- Wallet balances now use `BigInt` during ledger aggregation and convert back to JavaScript numbers only after safe-integer bounds are checked. Standalone wallet reads use a repeatable-read database snapshot so the ledger and active reservations are not read from different commit states.
- The calculation counts completed credits and debits using integer kobo and subtracts active withdrawal amount plus fee reservations.
- Request amounts are capped at 2,000,000,000 kobo (₦20,000,000), below PostgreSQL/Prisma signed 32-bit `Int` maximum. This prevents valid-looking API values from overflowing the existing `Int` columns.
- Korapay min/max deposit environment settings are bounded to the same safe storage limit.

### 2. Bank-account concurrency and safety
- Default-bank changes now take the same per-user database lock used by withdrawals and bank-account creation.
- An unverified bank account cannot be selected as the default payout account.
- Bank-account deletion now serializes with withdrawal creation, checks active reservations inside the transaction, and cannot delete an account used by a pending/approved/processing withdrawal.
- If the deleted account was the default, the most recently added verified account is promoted automatically.
- Account numbers remain AES-256-GCM encrypted at rest. Ordinary bank-account API responses only return last-four digits. Full account details are available only through the audited administrator endpoint.

### 3. Withdrawal and payout consistency
- Withdrawal requests continue to require an idempotency key and are serialized with other per-user spending/reservation operations.
- A verified Korapay payout is a real ledger debit. Payout settlement now also obtains the per-user lock before inserting the debit and releasing the active withdrawal reservation, preventing it from racing with a campaign spend or another withdrawal reservation.
- Legacy manually-confirmed payout settlement obtains the same per-user lock.
- Ambiguous provider responses remain reserved and are reconciled; the system does not blindly retry payout creation.
- Manual advertiser deposits remain administrator-only bookkeeping. A repeated external bank reference now returns HTTP 409 with a clear duplicate-reference error instead of a generic server error.

### 4. Financial summaries
- Earner/advertiser wallet summaries and the administrator financial summary include withdrawal fees in active reserved totals.
- Pending task rewards remain non-spendable; only completed ledger entries count toward wallet balance.

### 5. Automated tests
Added:
- `boostora-api/tests/financial-rules.test.ts` — credit/debit arithmetic, fee reservations, invalid kobo values, precision overflow and amount bounds.
- `boostora-api/tests/bank-crypto.test.ts` — AES-256-GCM round-trip, random IV, tamper detection, wrong-key rejection and invalid-key rejection.

## Database migration
No new database columns or tables were required in this Stage 7 hardening pass. The Stage 6 schema and existing Stage 3/4 payment and payout migrations are retained. Run `prisma validate`, `prisma generate`, and `prisma migrate deploy` in the configured deployment environment as part of release verification.

## Checks executed in this environment
| Check | Result |
|---|---|
| Dependency-free structural QA (`node scripts/qa-static.mjs`) | PASS — 51/51 |
| TypeScript/TSX syntax parse | PASS — 321 files, zero syntax diagnostics |
| Pure financial arithmetic runtime smoke | PASS — 4 assertions via TypeScript transpile harness; Vitest suite not run |
| AES-256-GCM runtime smoke | PASS — 4 assertions via TypeScript transpile harness; Vitest suite not run |
| Backend semantic TypeScript typecheck | Not run — project dependencies unavailable |
| Frontend semantic TypeScript typecheck | Not run — project dependencies unavailable |
| Vitest suite | Not run — Vitest dependency unavailable |
| Prisma validation/client generation | Not run — Prisma CLI unavailable |
| PostgreSQL transaction/concurrency integration tests | Not run — no PostgreSQL service available |
| Korapay sandbox bank resolution/deposit/payout | Not run — owner credentials and sandbox unavailable |
| Browser end-to-end walkthrough | Not run — production dependencies/build unavailable |

Structural checks and syntax parsing do not replace project typechecking, automated runtime tests, Prisma validation, database concurrency testing or provider sandbox verification.

## Owner configuration
See `STAGE_7_OWNER_SETUP.md`. Required backend configuration includes a persistent `BANK_ENCRYPTION_KEY`, Korapay test credentials, and the existing Resend/Cloudinary values from Stages 5 and 6.

## Acceptance status
Stage 7 source implementation and available offline checks: **implemented**.
Full Stage 7 acceptance: **not certified yet**. It requires successful dependency installation, semantic typechecks, Vitest, Prisma validation/generation, a disposable PostgreSQL test database, Korapay sandbox tests and browser walkthrough.

No credentials are included in this archive. Do not paste secrets into chat or commit them to GitHub.

## Files changed in this pass
- `boostora-api/src/lib/financial-rules.ts` (new)
- `boostora-api/src/services/financial.ts`
- `boostora-api/src/services/korapay-payouts.ts`
- `boostora-api/src/routes/financial.routes.ts`
- `boostora-api/src/routes/wallet.routes.ts`
- `boostora-api/src/config/env.ts`
- `boostora-api/.env.example`
- `boostora-api/STAGE_7_SCOPE.md`
- `boostora-api/README_STAGE_7.md`
- `boostora-api/tests/financial-rules.test.ts` (new)
- `boostora-api/tests/bank-crypto.test.ts` (new)
- `scripts/qa-static.mjs`
- `README.md`
- `README_STAGE_7_REPORT.md` (new)
- `STAGE_7_OWNER_SETUP.md` (new)
