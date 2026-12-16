# Boostora — Stage 4: Complete Korapay Payouts and Withdrawal Automation

Stage 4 extends the existing withdrawal and wallet ledger. It does not replace the existing Next.js, Express, TypeScript or Prisma application.

## Implemented workflow

1. Earners and advertisers can both manage bank accounts and request withdrawals from their own Boostora wallet.
2. The API obtains Nigerian banks and bank codes from Korapay. It validates the selected bank against that directory and resolves the 10-digit account number with Korapay before saving it. The resolved bank name and account name are authoritative; the browser cannot supply or override them.
3. Account numbers remain encrypted at rest using the existing AES-256-GCM bank encryption service. User responses expose only the last four digits. Admin full-number views remain separately audited.
4. A withdrawal requires an active, unrestricted, email-verified account, a Korapay-verified saved bank account, the configured minimum, sufficient available wallet balance and a unique server-generated reference. The request is protected by the existing `Idempotency-Key` and per-user database row lock.
5. The withdrawal reserves its amount while PENDING, APPROVED or PROCESSING. Admin approval is separate from payout initiation.
6. An admin initiates a single Korapay NGN bank payout using the same immutable withdrawal reference. The API checks the Korapay merchant NGN available balance first. The Korapay payout fees are captured separately from the provider response; the Korapay merchant balance must cover the transfer and provider fee; the Boostora user wallet is debited only by the withdrawal amount (plus any existing recorded user withdrawal fee, currently zero).
7. A successful payout response is not enough to debit the user's wallet. Boostora independently queries Korapay's transaction verification endpoint and requires an exact reference, amount and NGN currency match.
8. The signed `transfer.success` / `transfer.failed` webhook is stored idempotently and independently verified with Korapay before any ledger transition. Repeated webhooks cannot debit twice.
9. A successful verified payout changes the withdrawal to PAID and creates one unique COMPLETED WITHDRAWAL ledger debit. A verified failure changes it to FAILED and releases the reservation. A pending/delayed payout stays PROCESSING and reserved.
10. An ambiguous timeout, network failure or 5xx response stays PROCESSING with an UNKNOWN payout state. Funds remain reserved. The API never blindly resubmits the payout POST. An admin can reconcile it, and a background sweep queries Korapay every five minutes; neither path resubmits a payout.
11. A definite provider 4xx rejection fails the withdrawal and releases the reservation; timeout, conflict and rate-limit responses (408, 409, 425, 429) are treated as ambiguous and reconciled first. The user can submit a new request with a new reference after correcting the issue.

## Advertiser wallet withdrawals

The existing advertiser wallet can now withdraw available funds, including unspent campaign funds returned by the Stage 3 pause/cancel workflow. The credit remains in the advertiser's internal Boostora wallet until it is reused or paid out. New advertiser screens are available at:

- `/advertiser/wallet/bank-accounts`
- `/advertiser/wallet/withdrawals`

The existing earner screens remain available at `/earner/wallet/bank-accounts` and `/earner/wallet/withdrawals`.

## Admin lifecycle

Admin → Money → Withdrawals now includes earners and advertisers, searchable by username, email, reference, bank and account name. It shows the Korapay merchant available balance and payout state. Admin actions are:

- Approve or reject a pending withdrawal (rejection requires a note).
- Initiate Korapay payout for an approved withdrawal.
- Reconcile an in-flight/unknown/mismatched payout against Korapay.
- View full destination bank details only after an explicit confirmation; every view is audited.
- Close pre-Stage-4 PROCESSING rows using the legacy manual settlement controls. Those rows are tagged `LEGACY_MANUAL` by the migration and are never sent to Korapay automatically.

There is no admin “mark paid” control for a new Korapay payout. New payouts can become PAID only after provider verification.

## KYC and eligibility boundary

The existing application has no BVN/NIN capture, identity-document workflow or separate KYC vendor integration. Stage 4 does not invent or store highly sensitive identity numbers. Its enforced eligibility gate is: active and unrestricted Boostora account, verified email, and Korapay-resolved bank beneficiary details. Korapay's bank resolution verifies the recipient account name. This is not a claim that Boostora has completed BVN/NIN or regulatory identity KYC. If a formal KYC provider is later selected, its verified status can be added as an additional gate without changing the payout ledger.

## Environment configuration

Set these in `boostora-api/.env` (never in frontend variables):

```dotenv
PAYMENT_PROVIDER=korapay
PAYOUT_PROVIDER=korapay
KORAPAY_MODE=test
KORAPAY_LIVE_ENABLED=false
KORAPAY_SECRET_KEY=sk_test_...
API_URL=https://YOUR_PUBLIC_API_HOST
FRONTEND_ORIGIN=https://YOUR_FRONTEND_HOST
```

Use the matching Test-mode secret key from Korapay Dashboard → Settings → API Configuration. The secret key is used server-side for bank listing, account resolution, payouts, balance checks, transaction verification and HMAC webhook validation. It is never sent to the browser. The Korapay API key documentation specifies that secret keys are required for financial data and may be used for any API call. The payout provider remains disabled by default until `PAYOUT_PROVIDER=korapay` is explicitly set. Live mode is blocked unless `KORAPAY_LIVE_ENABLED=true` and the secret key is a live-mode key.

Configure the Korapay payout notification URL in the merchant dashboard to:

`https://YOUR_PUBLIC_API_HOST/api/webhooks/korapay`

The webhook uses `x-korapay-signature`, HMAC-SHA256 over `JSON.stringify(requestBody.data)`, signed with the same Korapay secret key. There is no separate webhook secret. The webhook route preserves the raw body and acknowledges provider callbacks with HTTP 200 after processing/recording them.

**Important:** Korapay payouts are disbursed from the merchant's Korapay balance, not from a user's wallet directly. Fund the Korapay merchant NGN balance before admin payout initiation. The admin withdrawal screen shows the current available balance. The platform must also be approved/enabled for Korapay payouts in the merchant dashboard.

## Database migration

The additive migration is:

`boostora-api/prisma/migrations/202612140004_korapay_payouts/migration.sql`

It adds bank-account verification metadata and payout submission/verification fields to withdrawals. It does not rewrite wallet history. Existing PROCESSING withdrawals are tagged `LEGACY_MANUAL` so they are not accidentally resubmitted to Korapay.

Run from `boostora-api`:

```bash
npm ci
npm run db:validate
npm run prisma:generate
npm run db:deploy
npm run typecheck
npm test
npm run build
```

## Korapay references

- Payout API: https://developers.korapay.com/docs/payout-via-api
- API keys: https://developers.korapay.com/docs/api-keys
- Webhooks: https://developers.korapay.com/docs/webhooks

## Verification and acceptance matrix

| Requirement | Implementation / test coverage |
|---|---|
| Live Nigerian bank list and bank-code mapping | `GET /api/financial/banks`; Korapay provider adapter |
| 10-digit account validation and name resolution | `POST /api/financial/bank-accounts/resolve`; account add/reverify routes |
| Secure bank details | Existing AES-256-GCM encryption; masked user views; audited admin reveal |
| Earner and advertiser withdrawal eligibility | Shared role-aware routes; active/unrestricted/email-verified and verified-bank gates |
| Minimum and available balance | API setting + integer-kobo ledger position; per-user row lock |
| Reservation | Existing PENDING/APPROVED/PROCESSING reservation calculation |
| Duplicate request protection | Existing per-user idempotency key + unique DB constraint |
| Korapay merchant balance check | `GET /merchant/api/v1/balances` before payout initiation |
| Payout initiation | `POST /merchant/api/v1/transactions/disburse` with stable withdrawal reference |
| Webhook signature and duplicate protection | `transfer.success` / `transfer.failed`; `ProviderEvent` unique event key |
| Independent payout verification | `GET /merchant/api/v1/transactions/:reference`; exact reference/amount/currency match |
| Ledger settlement | Unique `${withdrawal.reference}_DEBIT`; created only after verified success |
| Failure and delayed transfer behavior | Failed verification releases reservation; pending/unknown keeps it reserved |
| Timeout/5xx behavior | Mark UNKNOWN, reconcile only; no blind payout retry |
| Reconciliation | Admin action and five-minute background provider-status sweep |
| Notifications and audit | Request, approval/rejection, payout success/failure, admin actions and bank-detail views |
| Advertiser wallet withdrawal | New advertiser bank-account and withdrawal pages using the same wallet ledger |

Automated unit tests added/extended: `boostora-api/tests/korapay-provider.test.ts` and `boostora-api/tests/payout-rules.test.ts`. They cover bank listing/resolution auth, payout request payload, balance retrieval, payout verification, webhook HMAC/event parsing, exact-match settlement rules and ambiguous submission classification.

## Verification status in this build environment

- Static QA: **36/36** structural checks passed with Stage 4-specific assertions included.
- TypeScript/TSX syntax transpilation: **311 files, zero syntax diagnostics**.
- A dependency-free provider smoke run passed mocked bank listing, account resolution, payout creation/fee parsing, payout verification, merchant balance retrieval, webhook HMAC/event parsing and pure eligibility/settlement rules.
- Full npm install, TypeScript semantic typecheck, Vitest suite, Next.js build, Prisma validate/generate/migration deploy, PostgreSQL concurrency tests and real Korapay sandbox payout were not run because dependencies are not installed and this environment has no configured PostgreSQL database or Korapay credentials/public webhook endpoint. Do not treat source-level QA as production acceptance.
- The owner must provide the Korapay Test secret key, a public HTTPS API URL, configure the webhook URL and run the sandbox acceptance flow before enabling live payouts.
