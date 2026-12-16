# Boostora — Stage 24: External Integration Foundation

## Delivery status

**Provider-neutral integration foundation implemented. No live third-party provider is connected.** This is intentional: the Stage 23 archive says external services must not be connected or configured without the project owner's approval. No credentials were supplied and no provider was silently selected.

## Stage 23 deep-review summary

The supplied Stage 23 archive was inspected before changes. It contains both `boostora-api/` and `boostora-web/`, the Prisma schema, backend routes/services, frontend routes/components, and Stage 17–23 documentation. Stage 23 documents and the source files show these controls: HS256-only JWTs, bcrypt cost 12, per-account login lockout, whole-API and sensitive-route limits, AES-256-GCM bank-number encryption, row locks for key financial operations, unique ledger references, upload validation, role checks, CSP/security headers, and graceful shutdown.

The archive also explicitly states that these controls have not been validated against a live PostgreSQL database or production deployment. No `prisma/migrations/` directory or API package lockfile is present. Browser tokens remain in session/local storage; CSP includes `unsafe-inline`; rate limits are in-process; no 2FA exists; uploads are local disk; dependency audit, load tests and penetration tests remain outstanding. These limitations are not represented as solved by Stage 24.

## What Stage 24 adds

- Provider-neutral contracts for email, checkout/payment verification, signed webhook validation, normalized payment events, and payouts: `boostora-api/src/integrations/contracts.ts`.
- An explicit integration registry: `boostora-api/src/integrations/registry.ts`.
- A development-only console email transport: `boostora-api/src/integrations/providers/console-email.ts`.
- The existing mail service now delegates through the email provider boundary: `boostora-api/src/services/mailer.ts`.
- Explicit environment switches: `EMAIL_PROVIDER`, `PAYMENT_PROVIDER`, and `PAYOUT_PROVIDER`.
- A test asserting that payments and payouts remain disabled by default.

## What is deliberately not connected

- Paystack or Korapay checkout.
- Payment webhooks or live transaction verification.
- Bank payout APIs.
- Resend, Brevo, Termii, or another email delivery provider.
- Social platform APIs.

The contracts define the required security boundary but are not a claim that any provider integration is working. The registry returns no payment or payout adapter. There is no public deposit endpoint that pretends to initialize checkout, no webhook route that accepts unverified provider messages, and no automatic ledger credit from a browser redirect.

## Required owner decisions before live provider work

1. Approve a payment provider for advertiser deposits (for example Paystack or Korapay).
2. Approve an email delivery provider (for example Resend or Brevo; Termii is primarily an SMS option).
3. Decide whether withdrawals remain manually paid by an administrator initially or whether a payout provider should be integrated.
4. Supply test credentials only after the provider choice is approved. Never put credentials in source control or the ZIP.

## Financial safety rules for provider-specific implementation

- All amounts remain integer kobo and currency is NGN.
- The server creates the unique internal reference and amount; the browser cannot choose the amount credited.
- A return/redirect URL is never proof of payment.
- Verify transaction status with the provider and validate webhook signatures against the exact raw request body.
- Persist provider event IDs and enforce uniqueness before processing events.
- Credit the advertiser wallet exactly once inside a database transaction, with a unique ledger reference.
- Reject mismatched amount, currency, internal reference, user, or provider reference.
- Never log API secrets, full bank account numbers, or raw authorization headers.
- Payouts must be idempotent and reconcile provider status before marking a withdrawal paid.

## Configuration

The API `.env.example` now includes:

```env
EMAIL_PROVIDER=console
PAYMENT_PROVIDER=none
PAYOUT_PROVIDER=none
```

`console` only prints development email links and always reports `delivered: false`; in production it does not print credential-bearing links and does not deliver mail. Payment and payout providers remain disabled.

## Verification status

- Source review: completed.
- Provider contracts and registry: added.
- Live provider tests: not applicable; no provider approved or credentials configured.
- TypeScript compilation, Vitest, Prisma generation, database migration, API startup and frontend production build: **not run** in this environment because the archive has no installed dependencies and no live PostgreSQL service is available.
- No database schema change was made in this stage, so no migration is required for these interface-only additions.

## Next

Stage 24 provider-specific implementation requires the owner's approval of providers. After approval, implement the selected provider adapter(s), persistent payment-intent/webhook-event records, raw-body webhook route, transaction reconciliation and idempotent ledger settlement. Stage 25 QA should then verify the full lifecycle against provider sandbox credentials and a real test PostgreSQL instance.
