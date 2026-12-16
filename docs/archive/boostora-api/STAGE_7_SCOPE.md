# Boostora Stage 7 — Wallet, Withdrawals & Financial Logic

## Earner bank accounts
- GET /api/financial/bank-accounts
- POST /api/financial/bank-accounts
- PATCH /api/financial/bank-accounts/:id/default
- DELETE /api/financial/bank-accounts/:id

## Earner withdrawals
- POST /api/financial/withdrawals
- GET /api/financial/withdrawals

## Admin withdrawal operations
- GET /api/financial/admin/withdrawals?status=PENDING
- PATCH /api/financial/admin/withdrawals/:id with APPROVE, REJECT, PROCESS, MARK_PAID, or MARK_FAILED

## Admin finance
- POST /api/financial/admin/manual-deposits
- GET /api/financial/admin/financial-summary

## Financial rules
- Amounts are integer kobo (₦1 = 100 kobo).
- Only completed ledger transactions count as confirmed funds.
- Pending task rewards are not spendable.
- Pending/approved/processing withdrawals reserve funds.
- Withdrawals validate minimum amount and bank account ownership.
- Debit is ledgered only when an admin marks a withdrawal PAID.
- Manual advertiser deposits are admin-only and do not contact a provider.
- Withdrawal state transitions are constrained; users receive status notifications.
- Default minimum withdrawal is ₦5,000, configurable using MIN_WITHDRAWAL_KOBO.

## Implementation notes and production follow-ups
- The later Stage 4 Korapay work adds provider-resolved bank accounts, provider payout submission, signed webhooks and independent payout reconciliation. This supersedes the older manual `PROCESS`/`MARK_PAID` path for new automated withdrawals; legacy processing withdrawals retain a restricted manual settlement path.
- Bank account numbers are encrypted at rest with AES-256-GCM using the backend-only `BANK_ENCRYPTION_KEY`; ordinary API responses expose only the last four digits.
- Withdrawal creation uses idempotency keys and a per-user database lock. Verified payout settlement uses the same per-user lock before writing a ledger debit.
- Continue to run rate limits, semantic typechecks, unit/integration tests, Prisma validation/generation/deploy, PostgreSQL concurrency tests and Korapay sandbox acceptance before enabling live money movement.
- The Stage 7 hardening pass does not add schema columns or tables; earlier additive payment/payout migrations remain required.
