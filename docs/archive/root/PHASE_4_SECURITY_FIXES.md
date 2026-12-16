# Boostora Phase 4 — sign-in, abuse and campaign restrictions

## Implemented
- Login failure counters now increment only after a wrong password; the per-identifier/IP counter blocks at 10 failures per 15 minutes, while the account-wide counter escalates to CAPTCHA at 50 failures per hour instead of locking the account.
- A successful password login clears the matching identifier/IP counter. Administrator second-factor failures are scoped by administrator and IP and also contribute to the account-level escalation.
- Added Cloudflare Turnstile verification with a five-second timeout. It is required by the API on registration, forgot-password, resend-verification and public contact requests, and conditionally on login after the account failure ceiling.
- Added hashed per-email rate-limit keys. Verification emails share a 3/hour and 10/day allowance across registration and resend; password reset has the same limits. Duplicate-email registration returns a generic message and sends a rate-limited notice to the existing address.
- Public contact submissions no longer receive an acknowledgement email. Contact names are sanitised; submissions are stored for the existing admin list; support/admin alerts are aggregated to at most one per hour.
- Restricted advertisers cannot create, submit, increase or resume campaigns. They can still pause, stop or cancel campaigns to reduce exposure and return unspent funds.

## New environment variables
- API: `TURNSTILE_SECRET_KEY` — default empty; required in production.
- Web: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` — default empty; configure in production so the browser widget can render.

## Migrations
- None.

## Tests added/updated
- `tests/login-lockout.test.ts`: IP isolation, owner clean-IP access, account CAPTCHA escalation and admin 2FA IP scoping.
- `tests/captcha.test.ts`: Turnstile success, rejection, missing token, timeout and development-only skip.
- `tests/abuse-rules.test.ts`: hashed per-email keys, contact-name sanitisation and CAPTCHA threshold.
- `tests/campaign-access-rules.test.ts`: restricted advertiser write restrictions and allowed de-risking actions.
- `tests/security.test.ts`: production refusal when the Turnstile secret is missing.

## Verification
The implementation has not been run. Run the API and web typecheck, test and build commands in the root deployment runbook. Configure Turnstile test keys before browser testing.
