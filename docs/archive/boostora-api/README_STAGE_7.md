# Stage 7 — Wallet, Withdrawals & Financial Logic

Stage 7 scope is defined in `STAGE_7_SCOPE.md`. The supplied project already included the wallet and Korapay bank/payout integrations; the Stage 7 hardening pass adds safe ledger arithmetic, bounded kobo amounts, concurrency protection for bank account changes and payout settlement, duplicate manual-deposit handling, and unit tests for financial arithmetic and bank encryption.

## Key behavior
- Wallet money is integer kobo (₦1 = 100 kobo).
- Only completed ledger transactions contribute to confirmed balance.
- Pending task rewards are not spendable.
- Pending, approved and processing withdrawals reserve amount plus fee.
- Withdrawals require a unique idempotency key and are serialized per user.
- Bank account numbers are encrypted at rest with AES-256-GCM. The API normally returns only the last four digits.
- A Korapay payout is debited only after independent provider verification confirms the exact reference, amount and NGN currency.
- Unknown payout outcomes remain reserved and are reconciled. The payout creation request is not blindly retried.
- Manual advertiser deposits are admin-only bookkeeping and do not contact a payment provider.

## Install and run
1. Copy `.env.example` to `.env` and set a random 64-hex-character `BANK_ENCRYPTION_KEY`.
2. Configure PostgreSQL/Neon and Korapay test credentials if testing bank verification and payouts.
3. Run `npm ci`.
4. Run `npm run db:validate`, `npm run prisma:generate`, `npm run typecheck`, `npm test`, and `npm run build`.
5. Run `npm run db:deploy` after backing up the target database.

No Stage 7 schema migration is added by this hardening pass. See the root `STAGE_7_OWNER_SETUP.md` for the required credentials and sandbox acceptance checklist. Live money movement remains disabled until sandbox acceptance and explicit owner activation.
