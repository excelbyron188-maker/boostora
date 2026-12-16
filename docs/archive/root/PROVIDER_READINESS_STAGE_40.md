# Boostora — Provider Readiness, Stage 40

**No provider was connected. No provider name was chosen.** `EMAIL_PROVIDER=console`, `PAYMENT_PROVIDER=none` and `PAYOUT_PROVIDER=none` are unchanged and the registry still returns no payment or payout provider. All statements below come from reading the code; nothing was run against a live provider or database.

## What exists today
- Provider-neutral contracts for email, payments and payouts (`integrations/contracts.ts`) and an explicit allow-list registry that never infers a provider from credentials.
- Email: central `sendMail`; the console transport prints in development and **never reports delivery**.
- Money in: advertiser deposits are **admin-confirmed** (`POST` in `financial.routes.ts`, writes a `COMPLETED` `DEPOSIT` wallet transaction with a unique reference). Money out: withdrawals are requested by earners and processed by admins manually.
- `WalletTransaction.reference` and `Withdrawal.reference` are `@unique`; withdrawals have a per-user idempotency key.

## Findings
| # | Finding | Risk | Status |
|---|---|---|---|
| 1 | Email delivery results are ignored by callers. With the console provider in production, verification and reset emails are silently never sent while the user is told to check their email | High for launch | Start-up now prints a production notice (fixed, see below). The user-facing wording and what to do when delivery fails are an owner decision |
| 2 | No webhook endpoint, and `express.json()` is applied globally before all routes, so the raw request bytes needed for signature checking are not available | Blocker for payments | Design below; not built |
| 3 | No table to record provider events (event id, signature result, processed time). Without one, "enforce unique event processing" depends only on the wallet reference constraint | Blocker for payments | **Schema change; needs your approval.** Proposal below |
| 4 | No checkout/deposit-intent record (expected amount, our reference, status) to compare a payment against | Blocker for payments | Same schema approval |
| 5 | Payout provider: nothing between "approved" and "paid" beyond the manual status flow | Not needed while manual | Decision for owner |
| 6 | Social platform APIs: not integrated; manual verification workflow stays | Out of scope | Needs approval |

## Done in this stage (code only, nothing enabled)
1. `src/lib/payment-rules.ts` (**not imported by anything yet**): constant-time HMAC check over the raw body; exact-match check of a provider's report against OUR expected amount, reference and currency (integer kobo only); deterministic credit reference `DEP-<provider>-<eventId>` so a repeated event collides with the existing unique reference instead of crediting twice.
2. `productionWarnings` in `lib/prod-checks.ts`, printed once at start-up: a production server without a real email provider says so. It does not stop the server.

## Required before any payment provider is switched on
Owner decisions and items I cannot supply: which provider; sandbox keys; webhook signing secret; business and domain approvals; callback URL. Then:
1. **Approve a schema addition (not applied).** Two tables: `DepositIntent` (id, userId, our unique reference, expectedAmountKobo, currency, status, createdAt) and `ProviderEvent` (provider, providerEventId, rawSignatureOk, payload hash, processedAt, unique on provider + eventId). Additive only, no change to existing tables, test on a disposable PostgreSQL 16 first, rollback = drop the two tables.
2. **Raw body route.** Mount the webhook route before `express.json()` with `express.raw({ type: "application/json" })`, verify the signature on those bytes, then parse. Rate-limit it, answer 2xx quickly for duplicates.
3. **Credit exactly once, in one transaction:** insert `ProviderEvent` (unique), lock the intent, re-verify with the provider's API, run `checkPaymentMatchesOrder`, write the `DEPOSIT` wallet transaction using `depositCreditReference`, mark the intent complete, write an audit event. A browser redirect never credits anything; the amount always comes from our intent row.
4. **Failure cases to test against the sandbox:** duplicate webhook, delayed webhook, out-of-order events, failed payment, mismatched amount or currency, interrupted checkout, forged signature, replay of an old event.
5. Keep admin-confirmed deposits available as a fallback.

## Email (before turning it on)
Provider and sender domain approval; SPF/DKIM/DMARC on the domain; credentials in the server environment only; never log message bodies or links in production (reset links are credentials); retry with a limit and a visible failure state; have `resend-verification` and password-reset report honestly when sending failed; send a real test message. Do not call verification "working" until a real inbox receives it.

## Withdrawals / payouts
Recommended for launch: **keep manual processing** (you decide). If a payout provider is approved later: verify the recipient name against the saved bank account, send a server-generated reference with every payout, map provider statuses to the existing withdrawal states without adding new money transitions, reconcile pending payouts on a schedule, never auto-retry a payout that might have succeeded, and write an audit event per transition.

## Exit status
Nothing is operational because nothing was connected. No provider is considered ready until its sandbox and production workflows are tested.

## Questions for you
1. Which email provider (if any) for launch, and who owns the sending domain?
2. Which payment provider for deposits, and do you approve the two-table schema addition?
3. Are withdrawals manual at launch?
