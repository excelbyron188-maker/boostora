# Boostora Stage 4 — Implementation report

**Scope:** Complete Korapay payouts and withdrawal automation on the existing app, including advertiser wallet withdrawals introduced as a Stage 3 follow-on.

## Files changed / added

- `boostora-api/src/integrations/contracts.ts` — payout/bank directory/verification contracts.
- `boostora-api/src/integrations/providers/korapay.ts` — Korapay bank listing, account resolve, merchant balance, disbursement, verification and transfer webhook adapter.
- `boostora-api/src/integrations/registry.ts`, `src/config/env.ts`, `.env.example` — explicit payout provider enablement and secret-key, mode and HTTPS webhook safeguards.
- `boostora-api/src/services/korapay-payouts.ts` — submission, independent verification, webhook processing, ledger settlement, audit, notification and scheduled reconciliation.
- `boostora-api/src/lib/payout-rules.ts` — exact payout match and ambiguous-response rules.
- `boostora-api/src/routes/financial.routes.ts` — shared earner/advertiser bank accounts and withdrawals, bank resolution/reverification, admin lifecycle, balance and reconciliation endpoints.
- `boostora-api/src/server.ts` — payout webhook dispatch and scheduled reconciliation.
- `boostora-api/prisma/schema.prisma` and migration `202612140004_korapay_payouts` — verified bank metadata and payout attempt/status fields.
- `boostora-api/tests/korapay-provider.test.ts`, `tests/payout-rules.test.ts` — provider and settlement-rule coverage.
- `boostora-web/src/app/advertiser/wallet/bank-accounts/page.tsx`, `wallet/withdrawals/page.tsx` — new advertiser withdrawal screens.
- Existing earner bank/withdrawal screens now use Korapay bank resolution and provider-backed payout statuses.
- Advertiser wallet, profile, navigation and notification destinations now expose advertiser withdrawals.
- Admin withdrawal UI/API now supports both account types, provider balance, approval/rejection, payout submission, reconciliation and legacy manual closure.
- `README_STAGE_4.md` — configuration, workflow, migration, KYC boundary, test and acceptance guide.

## Money and state invariants

- The withdrawal amount is reserved while status is PENDING, APPROVED or PROCESSING.
- Only a provider-verified exact successful payout creates the unique withdrawal debit and moves a new Korapay withdrawal to PAID.
- Provider-confirmed failure releases the reservation without debiting the user's wallet.
- Pending, delayed, timeout, network and 5xx outcomes keep the withdrawal PROCESSING and reserved.
- No timeout or ambiguous result causes an automatic payout POST retry. Reconciliation only queries Korapay.
- A repeated webhook, reconciliation call or already-completed settlement cannot debit the wallet twice.
- Korapay payout fees are captured separately from the provider response; the merchant balance must cover the transfer and provider fee; Boostora user balance is debited by the withdrawal amount (plus any existing recorded user fee, currently zero).
- Advertiser funds returned from campaigns remain in the advertiser's internal Boostora wallet until reused or withdrawn.

## KYC boundary

The existing product has no formal BVN/NIN or identity-document KYC subsystem. This implementation gates payout requests on active/unrestricted account status, verified email and Korapay-resolved recipient bank ownership. It does not claim that this is BVN/NIN regulatory KYC and does not store those identity numbers.

## Checks actually executed

- `node scripts/qa-static.mjs`: 36/36 structural checks passed with Stage 4-specific assertions included.
- Global TypeScript transpile-only syntax scan: 311 `.ts`/`.tsx` files, zero syntax diagnostics.
- Dependency-free mocked Korapay provider smoke test passed bank listing, account resolution, payout creation/fee parsing, verification, balance retrieval, webhook signature/event parsing and pure payout/eligibility rules.
- Provider and payout-rule tests were authored but not executed (project dependencies unavailable).
- Full TypeScript semantic checks, Vitest, Next.js production build, Prisma validation/generation, PostgreSQL migration/concurrency tests and live Korapay sandbox payout remain unverified. No live credentials, database or public webhook URL are configured in this environment.

## Owner setup still required

Use Korapay Test-mode `sk_test_...` secret key in backend-only env vars, set `PAYOUT_PROVIDER=korapay`, `KORAPAY_MODE=test`, `KORAPAY_LIVE_ENABLED=false`, set the public HTTPS `API_URL`, configure the Korapay notification URL to `/api/webhooks/korapay`, deploy the additive migration and run the documented sandbox acceptance matrix. Live mode is intentionally not enabled.
