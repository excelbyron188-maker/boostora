# Boostora Stage 5 — Owner setup (no source-code edits)

Stage 5's email provider, durable outbox, notification preferences, support ticket workflows and admin email monitoring are implemented in the application. The owner should only need to configure accounts and environment variables; do not paste secrets into chat or commit them to GitHub.

## Resend account setup

1. Create/sign in to the Resend account that will send Boostora transactional email.
2. Add a domain you control under Resend Domains.
3. Publish the DNS records Resend displays (including its SPF/DKIM records and any other records it requests). Wait until the domain is verified.
4. Create a server-side API key in Resend. A sending-only key restricted to the verified domain is preferable if it has the permissions required for the send API.
5. In the backend service's Render Environment settings, set:
   - `EMAIL_PROVIDER=resend`
   - `RESEND_API_KEY` = the private API key
   - `EMAIL_FROM=Boostora <notifications@your-verified-domain.com>`
   - `EMAIL_REPLY_TO=support@your-domain.com` (optional)
   - `SUPPORT_EMAIL=support@your-domain.com` (optional; receives contact and ticket alerts)
6. Create a Resend webhook with endpoint `https://<your-public-api-host>/api/webhooks/resend` and subscribe to `email.delivered`, `email.delivery_delayed`, `email.bounced`, and `email.complained`.
7. Copy the webhook signing secret beginning `whsec_` into backend `RESEND_WEBHOOK_SECRET` on Render. Do not use the API key as the webhook secret.
8. Redeploy/restart the backend after changing environment variables.

## What each setting does

| Variable | Secret? | Used by | Needed |
|---|---|---|---|
| `EMAIL_PROVIDER` | No | Backend provider registry | Set to `resend` to enable sending |
| `RESEND_API_KEY` | **Yes** | Backend Resend adapter only | Required for real sending |
| `EMAIL_FROM` | No | Backend Resend adapter | Required; address/domain must be verified |
| `EMAIL_REPLY_TO` | No | Backend Resend adapter | Optional |
| `RESEND_WEBHOOK_SECRET` | **Yes** | Backend webhook verifier | Required to authenticate delivery-status webhooks |
| `SUPPORT_EMAIL` | No | Support/contact workflows | Optional, recommended |
| `EMAIL_WORKER_BATCH` | No | Backend outbox worker | Optional; defaults to 20 |
| `EMAIL_MAX_ATTEMPTS` | No | Backend outbox worker | Optional; defaults to 5 |

## Verify after deployment

- Register a controlled test account and confirm its verification email arrives.
- Request a password reset and confirm the reset email arrives.
- Confirm email delivery status in Admin → Email delivery. `SENT` means Resend accepted the API request; `DELIVERED` requires the verified webhook event.
- Create a support ticket with an image attachment, reply as a user, reply as an administrator, and verify notifications and email delivery.
- Confirm that users can change notification preferences and that future non-essential notifications follow those preferences.
- Check Resend's webhook event log and the backend logs if a delivery status is not updated.

## Safety

Never add these values to `NEXT_PUBLIC_*`, frontend environment variables, source files, GitHub, screenshots, or this chat. If a key is exposed, revoke it in Resend and create a replacement.
