# Boostora Stage 3 — Completion and Verification Report

**Date:** 14 December 2026  
**Input:** `Boostora_Stage_3.zip` (existing source tree `Boostora_Stage_24/`)  
**Implementation status:** **SOURCE IMPLEMENTATION COMPLETE**  
**Acceptance status:** **NOT FULLY VERIFIED — runtime/dependency/database/sandbox checks remain pending**

## 1. Stage 3 implementation delivered

### Korapay pay-ins

- Server-side Korapay Checkout Redirect adapter using `POST /merchant/api/v1/charges/initialize`.
- Supports the merchant-enabled card, bank-transfer and Pay with Bank channels configured in the request.
- Secret key is backend-only; the browser receives only the hosted checkout URL.
- Unique deposit references and required `Idempotency-Key` handling.
- Persisted deposit intents, expected NGN amount in integer kobo, expiry, status and provider references.
- Raw-body webhook endpoint mounted before `express.json()`.
- `x-korapay-signature` verification using HMAC-SHA256 over `JSON.stringify(data)` and the Korapay merchant Secret Key, compared using `timingSafeEqual`.
- Provider event deduplication, invalid-signature logging, retryable transient processing and admin reconciliation.
- Independent `GET /merchant/api/v1/charges/:reference` verification before wallet credit.
- Reference, paid status, amount and currency matching before credit.
- Exactly-once wallet credit protected by PostgreSQL row locking and unique ledger reference.
- Existing referral commission and in-app notification hooks retained in the deposit transaction.
- Advertiser deposit history and administrator deposit/event monitoring.
- Manual offline deposit workflow preserved as a separately audited fallback.
- Live processing requires both `KORAPAY_MODE=live` and `KORAPAY_LIVE_ENABLED=true`.

### Owner-approved campaign wallet return policy

- PAUSE now returns all unspent campaign funds to the advertiser's internal Boostora wallet immediately.
- CANCEL, STOP and campaign rejection return unspent held funds as before.
- Funds for pending submissions remain reserved until review completes.
- If a pending submission is rejected while the campaign is paused/stopped/cancelled/rejected, its held amount is returned exactly once.
- If the pending submission is approved, the engagement is recorded as spent; it is not refunded.
- RESUME re-reserves the amount required for remaining engagements from the advertiser's available wallet balance. The status change and wallet debit occur in one database transaction; insufficient balance rolls back the resume.
- Repeated pause/resume cycles use separate event-linked ledger references, avoiding the prior single-refund-reference limitation.
- Requests to refund already-spent completed engagements are disabled. Historical requests remain readable and administrators may close them, but cannot approve them under this policy.
- These are internal ledger transfers only. They do not call Korapay's external refund API or return money to the original payment instrument.

## 2. Exact Korapay values the owner needs

For this Checkout Redirect implementation, the owner needs:

1. **Korapay Test Secret Key** from the Korapay dashboard: switch to Test mode → Settings → API Configuration → API Keys. It should have the `sk_test_` prefix. Put it in backend `KORAPAY_SECRET_KEY`.
2. Set backend `PAYMENT_PROVIDER=korapay` and `KORAPAY_MODE=test`.
3. Set `API_URL` to the publicly reachable HTTPS backend origin and configure the notification URL `https://YOUR_API_HOST/api/webhooks/korapay` (the app also passes this as the per-checkout `notification_url`).

**No separate webhook secret/hash is required.** Korapay's documented `x-korapay-signature` is HMAC-SHA256 over the JSON serialization of the webhook `data` object using the same merchant Secret Key. The server computes it automatically. A Korapay Public Key exists in the dashboard but is not needed by this server-to-server Checkout Redirect flow. Never paste a public key in place of the secret key, and never put the secret key in a frontend environment variable.

The same environment variable holds a different key when switching to live mode. Live mode must remain disabled until sandbox tests, merchant go-live approval and an explicit launch decision are complete.

## 3. Documentation created in this completion pass

- `README_STAGE_3.md`
- `boostora-api/README_STAGE_3.md`

The Korapay adapter, deposit service, additive Prisma migration, provider tests, advertiser checkout form and admin deposit monitor were already present in the supplied Stage 3 archive. They were inspected and retained as part of the completed implementation.

## 4. Files modified in this completion pass

- `boostora-api/src/services/campaign-funds.ts` — repeated pause refunds and paused-submission rejection refunds; no spent-work refund approvals.
- `boostora-api/src/services/campaign-lifecycle.ts` — pause returns unspent wallet funds; resume re-reserves required funds atomically.
- `boostora-api/src/lib/campaign-rules.ts` — resume top-up calculation and spent-refund eligibility aligned to policy.
- `boostora-api/tests/campaign-rules.test.ts` — updated refund-policy tests and added pause/resume funding coverage.
- `boostora-api/src/routes/campaigns.routes.ts` — disables new requests to refund completed engagement spend.
- `boostora-api/src/routes/admin-campaigns.routes.ts` — prevents approval of historical requests for spent campaign funds.
- `boostora-api/.env.example` — exact Korapay server configuration comments; no fabricated webhook-secret variable.
- `boostora-web/src/lib/advertiser-rules.ts` — explains pause return and resume re-funding.
- `boostora-web/src/app/advertiser/campaigns/[id]/page.tsx` — shows wallet-return policy and displays refunded/top-up amounts.
- `boostora-web/src/lib/advertiser-api.ts` — types the top-up response.
- `boostora-web/src/app/admin/campaigns/[id]/page.tsx` — clarifies admin pause/resume funding behavior.
- `boostora-web/src/app/advertiser/refunds/page.tsx` and `boostora-web/src/app/advertiser/profile/page.tsx` — historical refund requests copy updated.

## 5. Database changes

The Stage 3 additive Prisma migration already present in the archive creates `DepositIntentStatus`, `DepositIntent` and `ProviderEvent`, with unique references/idempotency keys, indexes and a foreign key to `User`. Existing wallet ledger history is not overwritten. The campaign pause/resume wallet behavior uses existing `Campaign`, `CampaignEvent` and `WalletTransaction` fields; no further schema migration was necessary in this completion pass.

The migration was not applied to a live or disposable PostgreSQL database in this environment.

## 6. Verification performed in this environment

| Check | Result | Detail |
|---|---|---|
| Archive extraction | PASS | Existing project tree retained |
| Static QA | PASS | 27/27 structural checks |
| TypeScript/TSX syntax transpilation | PASS | 287 files, zero syntax diagnostics |
| Campaign wallet-return executable checks | PASS | integer-kobo refund, resume top-up and no spent-refund eligibility |
| Korapay adapter tests authored | PRESENT | Vitest tests cover HMAC, event parsing, initialization, verification and amount conversion |
| Full Vitest suite | NOT RUN | dependencies unavailable |
| Backend typecheck/build | NOT RUN | dependencies unavailable |
| Frontend typecheck/build | NOT RUN | dependencies unavailable |
| Prisma validate/generate | NOT RUN | Prisma CLI unavailable |
| PostgreSQL migration/fresh install/upgrade | NOT RUN | no disposable PostgreSQL database configured |
| Korapay sandbox | NOT RUN | no test merchant secret or public HTTPS endpoint in this environment |

An online `npm ci` attempt timed out. An offline attempt could not complete because required packages were not present in the npm cache. These are verification limitations, not evidence of a passing build.

## 7. Stage 3 acceptance assessment

| Acceptance criterion | Assessment |
|---|---|
| Korapay test configuration | Implemented; requires owner Test Secret Key to connect |
| Checkout initialization | Implemented; adapter tests authored; sandbox not run |
| Webhook signature validation | Implemented against current official Korapay guidance; runtime/sandbox not run |
| Independent provider verification | Implemented; sandbox not run |
| Duplicate webhook protection | Implemented with event uniqueness and ledger idempotency; PostgreSQL concurrency test pending |
| Failed payment and mismatch handling | Implemented in source; integration tests pending |
| Exactly-once wallet credit | Implemented transactionally; database concurrency test pending |
| Admin deposit monitoring/reconciliation | Implemented in source; browser verification pending |
| Internal campaign unspent-funds return | Implemented for pause/cancel/stop/rejection |
| Pending submissions reservation | Implemented; pure calculation checks passed |
| Resume re-funding | Implemented atomically; pure calculation checks passed |
| External Korapay refunds | Not applicable to the clarified business policy; no provider refund is triggered |
| Full builds, Prisma migration and sandbox | Not verified |

**Conclusion:** The requested Stage 3 application source is implemented, including the clarified internal wallet refund behavior. It is not honestly marked acceptance-passed or production-ready until the automated suite, full builds, Prisma migration against PostgreSQL, and Korapay sandbox walkthrough have succeeded.

## 8. Cross-stage requirement captured from owner clarification

Returned unspent funds are credited to the advertiser's wallet and are available to use for another campaign. The owner also expects an advertiser to be able to withdraw available wallet funds to a bank account. The current withdrawal routes are earner-only and Korapay payouts are outside Stage 3; Stage 4 must therefore extend bank-account management, withdrawal requests, reservations, admin review and Korapay payout processing to advertiser accounts too. Stage 4 is now implemented in `README_STAGE_4.md` and `STAGE_4_REPORT.md`; advertiser withdrawals use the same Korapay payout workflow as earner withdrawals. This remains an internal wallet withdrawal, not an external Korapay pay-in refund.

## 9. Owner launch inputs (not further development)

- Paste the Korapay **Test Secret Key** into backend `KORAPAY_SECRET_KEY`.
- Set `PAYMENT_PROVIDER=korapay` and `KORAPAY_MODE=test`.
- Configure public HTTPS `API_URL` and Korapay webhook URL `/api/webhooks/korapay`.
- After sandbox verification and merchant approval only, replace with the Live Secret Key, set `KORAPAY_MODE=live`, and deliberately enable `KORAPAY_LIVE_ENABLED=true`.

No public key or separate webhook signing hash is needed for the current redirect flow.

## 10. Official Korapay references

- Checkout Redirect: https://developers.korapay.com/docs/checkout-redirect
- Webhooks/signature/retry behavior: https://developers.korapay.com/docs/webhooks
- API key types and dashboard location: https://developers.korapay.com/docs/api-keys
- Charge verification: https://developers.korapay.com/docs/accepting-card-payments-with-apis
