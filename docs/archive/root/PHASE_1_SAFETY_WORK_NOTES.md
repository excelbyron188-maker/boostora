# Boostora Phase 1 safety work — checkpoint notes

This archive contains source changes made against the uploaded `Boostora_Stage_10_Final_QA.zip`.

## Implemented in this checkpoint

- H1 payout submission and verification now have separate error boundaries. Only an error thrown by `createPayout` is classified with `payoutSubmissionOutcome`. A verification or settlement error after provider submission leaves the withdrawal in `PROCESSING` for reconciliation.
- Payout submission acceptance is persisted conditionally so a fast webhook settlement cannot be overwritten by a late `ACCEPTED` update.
- Payout settlement and payout claims use a consistent per-user lock order. A verified late `PAID` result can override a prior `FAILED`/`REJECTED` state, writes the unique debit ledger entry, creates a high-severity fraud flag, and notifies active administrators and the user.
- M1 payout 404 reconciliation tracks `payoutNotFoundCount`, uses `PAYOUT_NOT_FOUND_GRACE_HOURS` (default 24), and exposes an admin-only `mark-not-sent` action requiring a 10-character note and fresh Korapay verification. Reconciliation continues to accept `NOT_FOUND_AT_PROVIDER` so a later provider success can still settle.
- M2 withdrawal approval and payout claim recheck account status while holding the user's row lock. Suspending, banning, or deactivating an account cancels PENDING/APPROVED withdrawals and releases their reservations; PROCESSING payouts remain in flight and are surfaced/notified for admin attention. Admin withdrawal rows now show non-active account status.
- M7 wallet ledger aggregation now uses a single SQL `SUM` over completed ledger rows with BigInt/safe-integer checks, and adds the `(userId, status)` index. A test-mode parity comparison uses the existing pure calculation. Advertiser withdrawable funds use this same balance after active withdrawal reservations; every advertiser request is explicitly created as `PENDING`, and the existing admin-only approval action is required before payout submission. Rejection releases the reservation; approval does not release it.
- M9 adds `AMOUNT_MISMATCH`, stores provider-verified amount and under/over direction, alerts active admins, and provides admin resolution actions. `CREDIT_VERIFIED_AMOUNT` re-verifies with Korapay and credits exactly the verified amount without referral commission; `MARK_REFUND_AT_PROVIDER` records the admin note and closes the intent without crediting.

## Not complete / must not be treated as production-ready

- M7 advertiser withdrawal gating was subsequently clarified by the owner as administrator approval. `getAdvertiserWithdrawableKobo(userId, tx)` now uses the completed-ledger balance after active withdrawal reservations; advertiser requests are created as `PENDING`, admin approval is required before payout submission, approval keeps the reservation in place, and rejection releases it. No automatic time-based release is used.
- An opt-in M7 database integration test was added for advertiser reservation behavior. Service-level database integration tests for the H1/M1/M2/M9 paths have not yet been added. Existing pure payout/payment rule tests cover basic classification and amount-comparison cases, but they do not prove those database transaction paths.
- Full Prisma generation, TypeScript typecheck, Vitest suite, and production build were not run. `npm ci` could not complete in this environment (offline cache miss / install timeout).
- The static structural QA script was run and reported **58/58 checks passing**. This is not a substitute for typechecking or tests.
- No migration was applied, no live Korapay request was made, no production database was accessed, and nothing was deployed.

## Migration

New migration: `boostora-api/prisma/migrations/202612150001_phase1_financial_safety/migration.sql`

It adds:
- `WalletTransaction(userId, status)` index.
- `Withdrawal.payoutNotFoundCount` with default 0.
- `DepositIntent.verifiedAmountKobo` and `DepositIntent.mismatchDirection`.
- `AMOUNT_MISMATCH` to `DepositIntentStatus`.

Rollback guidance:
- The index can be removed with `DROP INDEX IF EXISTS "WalletTransaction_userId_status_idx";`.
- The two nullable deposit columns and payout count column can be dropped if no application version uses them.
- PostgreSQL enum values cannot be safely removed with a simple rollback. If reverting the application, leave `AMOUNT_MISMATCH` unused; do not attempt to drop the enum value in place.
- The migration has **not** been applied to any database.

## Environment

`PAYOUT_NOT_FOUND_GRACE_HOURS` is optional and defaults to `24`. Set it only if the business owner approves a different grace period.

## Commands to run after dependencies are available

From `boostora-api/`:

```bash
npm ci
npm run db:validate
npm run prisma:generate
npm run typecheck
npm test
npm run build
```

Then run the frontend checks from `boostora-web/`:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Do not apply the migration to production until the missing H3 hold rule is confirmed, the integration tests are added, and all checks pass against a staging database.
