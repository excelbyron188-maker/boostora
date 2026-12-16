# Boostora security controls

This document describes the security boundaries implemented in the repository. It is an operational summary, not a substitute for independent penetration testing or provider sandbox acceptance.

## Authentication and sessions

- Browser authentication uses opaque, database-backed sessions in an HttpOnly cookie. Production uses the `__Host-boostora_session` cookie with Secure, SameSite=Lax, Path=/ and no Domain attribute.
- Cookie-authenticated state-changing requests must have the exact configured frontend Origin. CORS is restricted to `FRONTEND_ORIGIN`.
- Legacy Bearer JWT browser authentication has been removed. The advertiser `bst_...` API key remains separate and is accepted only by the public API-key middleware.
- Password changes invalidate older sessions. Administrator functions require TOTP when `ADMIN_2FA_REQUIRED=true`; production defaults to requiring it and refuses unsafe configuration except for the explicitly named emergency override.

## Money and provider safety

- Money is represented as integer kobo in the database. Wallet ledger references are unique and idempotent; balance-changing workflows use the user's row lock.
- Korapay callbacks are not trusted as proof of payment. The backend verifies provider state independently before crediting or settling. Payout submission outcomes that may have reached Korapay are reconciled rather than blindly resubmitted.
- Keep Korapay in test mode until pay-in, payout, webhook, timeout and reconciliation sandbox scenarios have been exercised. Live mode requires explicit provider configuration and `KORAPAY_LIVE_ENABLED=true`.
- Admin money actions use password step-up and the dual-control workflow where configured by the application. Never share admin passwords or backup codes.

## Abuse and rate limiting

- Sensitive authentication and money routes have PostgreSQL-backed shared rate limits. The broad API safety-net limiter is in memory per process and is periodically swept/capped.
- Registration, password reset, verification resend, public contact and escalated login use Cloudflare Turnstile. Production requires `TURNSTILE_SECRET_KEY`; the site key is public and belongs only in the web environment.
- Public contact requests are stored for admin review, do not send free-text acknowledgements to submitters, and aggregate admin alerts.
- Invalid Korapay webhook signatures are not written as unbounded unique database rows; the process keeps a bounded hourly counter.

## Upload isolation and storage

- New uploads are tagged `PROOF` or `SUPPORT`. A proof image cannot be attached to a support ticket and support evidence cannot be attached as task proof. Legacy uploads without an unambiguous purpose must be uploaded again.
- Production should use private Cloudinary storage. Keep Cloudinary API credentials server-side; never place them in `NEXT_PUBLIC_*` variables.
- Proof cleanup uses row locks and deletion leases so cleanup cannot race an attachment.

## Deployment operations

- Use `app.yourdomain.com` and `api.yourdomain.com` on the same registrable domain; do not use managed preview hostnames for production.
- Only the API service applies Prisma migrations during Render pre-deploy. The dedicated worker is the sole production background-job runner.
- Keep database, encryption, provider and CAPTCHA secrets out of source control and chat. Enter them locally or through Render's environment-variable settings. Back up `BANK_ENCRYPTION_KEY`; losing it makes encrypted bank account numbers unreadable.
- Do not deploy until the initial `0_init` migration exists, a blank Neon branch migrates cleanly, schema drift is zero, and all project checks have been run successfully by the owner.

## High-value payout dual control

Withdrawals at or above `ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO` require two distinct administrators: one administrator approves the withdrawal and another initiates the Korapay payout. The payout service enforces this inside the user-locked and withdrawal-locked claim transaction, not only in the admin interface. A high-value stuck payout cannot be marked not sent unless the resolving administrator is different from both the approver and payout initiator. Historical high-value rows without an approver or initiator attribution fail closed and require an administrator to correct the approval history before funds can be released.
