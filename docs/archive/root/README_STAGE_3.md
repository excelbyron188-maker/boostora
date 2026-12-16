# Boostora Stage 3 — Korapay Pay-ins and Advertiser Wallet Returns

## Scope delivered

This stage implements Korapay-hosted Checkout Redirect for advertiser deposits, server-side charge verification, signed webhooks, exactly-once wallet credits, deposit intent/provider-event persistence, admin monitoring/reconciliation, and the advertiser wallet funding UI.

It also aligns campaign funding with the owner's confirmed wallet-return policy:

- Pausing a campaign immediately returns the campaign's unspent available funds to the advertiser's Boostora wallet.
- Funds reserved for submissions still awaiting review remain held until each submission is decided.
- If a pending submission is rejected while the campaign remains paused/stopped/cancelled, its reserved amount is returned to the advertiser wallet exactly once.
- If the pending submission is approved, that engagement is counted as spent and is not returned.
- Cancelling/stopping/rejecting a campaign returns remaining unspent funds.
- Resuming a paused campaign re-reserves the required amount from the advertiser's available Boostora wallet balance. Resume fails atomically if the wallet cannot cover the required amount.
- Funds already spent on completed engagements are not refundable under this policy. The legacy request UI/API is disabled for new requests; historical records remain readable.
- These are internal Boostora ledger movements. They are not Korapay refunds and do not send money back to the original card/bank payment instrument.

## Korapay credentials — exact owner configuration

The selected integration uses **Checkout Redirect** and server-side API calls.

1. Sign in to the Korapay merchant dashboard.
2. Switch the dashboard to **Test mode**.
3. Open **Settings → API Configuration**.
4. Copy the **Test Secret Key** (expected prefix `sk_test_`).
5. Put it in the backend environment only as `KORAPAY_SECRET_KEY`.
6. Set `PAYMENT_PROVIDER=korapay` and `KORAPAY_MODE=test`.
7. Set `API_URL` to the public HTTPS backend origin. Configure the Korapay notification/webhook URL as `https://YOUR_API_HOST/api/webhooks/korapay` (or pass it through the checkout's `notification_url`, which this implementation does).

**No separate webhook secret/hash is required for this integration.** Korapay documents `x-korapay-signature` as an HMAC-SHA256 signature over `JSON.stringify(request.body.data)`, using the same merchant Secret Key. The backend computes and timing-safely compares that signature. The webhook route preserves the request body and verifies the provider transaction before crediting a wallet.

The Korapay **Public Key** is available in the dashboard but is not required for this server-to-server Checkout Redirect flow. Do not paste it into the backend in place of the secret key. Do not place the secret key in any `NEXT_PUBLIC_*` frontend variable.

## Backend environment

Required values for sandbox pay-ins:

```dotenv
PAYMENT_PROVIDER=korapay
KORAPAY_SECRET_KEY=sk_test_REPLACE_WITH_TEST_SECRET
KORAPAY_MODE=test
KORAPAY_LIVE_ENABLED=false
API_URL=https://your-public-api-host.example
FRONTEND_ORIGIN=https://your-frontend-host.example
KORAPAY_MIN_DEPOSIT_KOBO=100000
KORAPAY_MAX_DEPOSIT_KOBO=100000000
KORAPAY_CHECKOUT_TTL_MINUTES=60
```

`KORAPAY_SECRET_KEY` is secret and backend-only. `KORAPAY_MODE` and the deposit bounds are non-secret operational settings. The backend must be reachable from Korapay over public HTTPS for webhooks. Keep live activation disabled during testing.

## Payment flow

1. Authenticated advertiser requests a deposit amount in integer kobo.
2. Backend enforces minimum/maximum and whole-naira NGN amount requirements.
3. Backend creates a uniquely referenced, idempotent deposit intent.
4. Backend initializes `POST https://api.korapay.com/merchant/api/v1/charges/initialize` with Bearer Secret Key and returns Korapay's HTTPS `checkout_url`.
5. Browser redirects to Korapay-hosted checkout. The browser redirect is never treated as proof of payment.
6. Korapay sends `charge.success` or `charge.failed` to `/api/webhooks/korapay`.
7. Backend verifies `x-korapay-signature`, deduplicates the provider event, independently queries `GET /merchant/api/v1/charges/:reference`, and checks reference, paid status, amount and NGN currency.
8. In a PostgreSQL transaction with row locking and unique ledger reference, Boostora credits the advertiser wallet once and records notification/referral processing.
9. The advertiser and administrators can view deposit status. Admins can query Korapay again to reconcile an outstanding intent.

## Important accounting distinction

Korapay is the external pay-in processor. Boostora owns the internal wallet ledger. A Korapay deposit credits the advertiser's Boostora wallet only after verified provider success. Campaign funding debits that wallet into campaign-held funds. Pausing/cancelling/stopping a campaign returns the unspent portion to the same wallet as a completed `REFUND` ledger credit. It does not initiate a Korapay refund. The returned balance is available in the advertiser wallet for new campaigns. The separate bank-payout workflow is handled in Stage 4; the owner has clarified that Stage 4 must permit advertiser wallet withdrawals as well as earner withdrawals.

## Database

Apply the additive migration using the project's normal Prisma migration process against a backup-backed non-production database first:

```bash
cd boostora-api
npm ci
npx prisma validate
npx prisma generate
npx prisma migrate deploy
```

Do not run migration commands against production until the migration has been reviewed and the database backed up.

## Local verification

```bash
cd boostora-api
npm test
npm run typecheck
npm run build
```

The Korapay provider tests mock HTTP and test signature, event normalization, checkout initialization, verification and kobo conversion. Those tests are not a live Korapay sandbox transaction. The sandbox checklist is in `STAGE_3_REPORT.md`.

## Korapay references

- Checkout Redirect: https://developers.korapay.com/docs/checkout-redirect
- Webhook signature and retry guidance: https://developers.korapay.com/docs/webhooks
- API key location and test/live key distinction: https://developers.korapay.com/docs/api-keys
- Charge verification: https://developers.korapay.com/docs/accepting-card-payments-with-apis
