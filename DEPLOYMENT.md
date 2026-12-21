# Boostora deployment and database migration runbook

This document is the deployment source of truth for the Render API, background worker, Next.js web service and Neon PostgreSQL database. Do not run schema changes against production until the staging procedure below has completed.

## One-command local pre-deployment run

From the repository root, run `bash scripts/predeploy.sh`. The script installs the locked API and web dependencies, generates the missing `0_init` baseline using Prisma (if absent), runs Prisma validation/generation, API and web typechecks, unit tests and builds, reports dependency-audit findings without hiding them, runs PostgreSQL integration tests when `TEST_DATABASE_URL` points to a separate disposable Neon branch, and finishes with `scripts/qa-static.mjs`. It stops on build, typecheck, unit-test, migration-generation or static-QA failures. Do not point `TEST_DATABASE_URL` at production.

## 1. Production domains and environment

Use two custom HTTPS subdomains under the same registered domain, for example:

- Web: `https://app.YOURDOMAIN.com`
- API: `https://api.YOURDOMAIN.com`

Do not use Render/Vercel/Netlify/Heroku/Pages preview hostnames for production. Production startup deliberately refuses `.onrender.com`, `.vercel.app`, `.netlify.app`, `.herokuapp.com` and `.pages.dev`, and also refuses frontend/API URLs that do not share the same registrable domain. The check uses the Mozilla Public Suffix List, including private suffix rules.

Configure the custom domains in Render and your DNS provider, point the records to the targets Render supplies, wait for DNS propagation, and confirm HTTPS certificates are active before setting production origins. Do not guess CNAME targets; copy the values shown by Render for each service.

Set these values. If an existing administrator has not enrolled yet, keep the API restricted during initial setup, enroll all administrator accounts through the admin 2FA enrollment endpoints, securely store backup codes, and then set `ADMIN_2FA_REQUIRED=true` before public launch. The Render Blueprint defaults this setting to `true`; do not make the service publicly available while temporarily disabling it for enrollment.

| Service | Variable | Value |
|---|---|---|
| API | `FRONTEND_ORIGIN` | `https://app.YOURDOMAIN.com` (origin only; no path) |
| API | `API_URL` | `https://api.YOURDOMAIN.com` (origin only; no path) |
| API | `TRUST_PROXY_HOPS` | `1` for Render directly; `2` only when Cloudflare is an additional trusted proxy in front of Render |
| API and worker | `RUN_JOBS_IN_API` | `false` in production; local API-only development defaults to `true` |
| API | `ADMIN_2FA_REQUIRED` | `true` after every admin has enrolled in TOTP and stored backup codes securely |
| Web | `NEXT_PUBLIC_API_URL` | `https://api.YOURDOMAIN.com` |
| Web | `NEXT_PUBLIC_SITE_URL` | `https://app.YOURDOMAIN.com` |

`TRUST_PROXY_HOPS` accepts only integers from `0` through `3` and defaults to `1`. Use `0` only when the API is directly exposed without a reverse proxy. Incorrect hop counts can make client IPs unreliable; never set `2` just because Cloudflare is used for DNS. Cloudflare must actually proxy the request and the forwarded chain must be configured as expected.

The API keeps the session cookie host-only: production uses `__Host-boostora_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and no `Domain` attribute. CORS allows only the exact `FRONTEND_ORIGIN`; do not use `*` or a comma-separated origin list.

## Proof screenshot optimisation

New task-proof screenshots are re-encoded in the browser as WebP before upload. The optimiser targets approximately 200 KB, tries quality reduction before further downscaling, and preserves a minimum 1,600 px long edge when it must resize. If the target cannot be reached without excessive degradation, it keeps the best readable result (up to the existing API upload ceiling). Existing stored screenshots are not rewritten; the change applies to new uploads.

## Google sign-in and email provider failover

Google OAuth is optional and stays hidden in the web UI until `NEXT_PUBLIC_GOOGLE_SIGNIN=on` is set on the web service. Configure a Google OAuth 2.0 **Web application** client and add this exact authorised redirect URI:

`https://app.YOURDOMAIN.com/api/auth/google/callback`

Set these server-only variables on the API service:

| Variable | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |

Set `NEXT_PUBLIC_GOOGLE_SIGNIN=on` on the web service only after the Google client and redirect URI are configured. Google verifies the mailbox. A new registration through Google is activated immediately (`AccountStatus.ACTIVE`) and its verified-email session is created as part of registration; the flow retains account type, terms acceptance and an optional referral code. This is intentionally different from the standard email/password signup flow, which follows its configured verification and activation process. Existing users can link the Google identity matching their verified email, but an existing account that is pending platform activation remains pending. Administrator accounts cannot use Google sign-in, so administrator 2FA is not bypassed.

For primary/backup transactional email, set the API service to:

| Variable | Value |
|---|---|
| `EMAIL_PROVIDER` | `brevo-resend` |
| `BREVO_API_KEY` | Brevo transactional API key |
| `BREVO_DAILY_LIMIT` | Local daily cap before failover; defaults to `280` (configurable up to `300`) to avoid Brevo Free transactional messages entering its post-limit retry queue |
| `RESEND_API_KEY` | Resend API key |
| `EMAIL_FROM` | Same verified sender identity in both providers, e.g. `Boostora <mail@YOURDOMAIN.com>` |
| `EMAIL_REPLY_TO` | Optional support reply-to address |

Brevo is attempted first. The worker tracks Boostora-accepted Brevo sends and switches to Resend at `BREVO_DAILY_LIMIT`; it also falls back if Brevo explicitly reports quota/rate-limit exhaustion. The default cap of 280 leaves a safety buffer below Brevo Free’s published 300/day limit because Brevo can hold transactional messages in its own retry queue after the daily ceiling. Other provider errors remain in the durable outbox retry path to avoid sending duplicates when acceptance is uncertain. Keep both providers' sender/domain authentication configured. The existing worker must remain running for queued email delivery. The API and worker need the same email environment variables.

For the current **Render Free test deployment**, Render does not provide a free background-worker service. Set `ALLOW_RENDER_TESTING=true` and `RUN_JOBS_IN_API=true` on the API service so the existing durable email outbox and maintenance jobs run inside the API process. Run only one API instance in this mode. Free web services can spin down after 15 minutes of inactivity, so queued messages may wait until the API wakes again. This is a test-only compromise, not the production topology. Before public production launch, set `ALLOW_RENDER_TESTING=false`, set `RUN_JOBS_IN_API=false`, and deploy the dedicated paid background worker.

Set `NEXT_PUBLIC_EMAIL_DELIVERY=on` on the web service so registration and verification screens display the active email workflow. Never put provider API keys in the web service or source control.

## 2. Render migration ownership

Only the `boostora-api` web service runs `npx prisma migrate deploy` in its `preDeployCommand`. The `boostora-worker` must not run migrations; it starts only the worker process. The API has `RUN_JOBS_IN_API=false` in production, so recurring email, expiry, proof cleanup, payout reconciliation and security cleanup jobs run only in the worker. The API still loads settings at startup and refreshes admin settings every minute. This prevents two services from racing to apply migrations or duplicate background work.

Before a production deploy:

1. Back up the Neon database and retain the backup identifier.
2. Deploy the API's migration using Render's API service pre-deploy command.
3. Confirm the API health endpoint `/api/health/database`.
4. Confirm the worker starts without trying to run migrations.
5. Deploy the web service after the API is healthy.

Do not enable live Korapay money movement as part of a migration or domain change. Provider activation remains a separate owner-approved operation.

## 3. Initial Prisma baseline (already committed)

The repository currently contains `boostora-api/prisma/migrations/0_init/migration.sql` and `boostora-api/prisma/baseline-schema.prisma`. The baseline is the pre-Stage-2 starting point and must remain lexically before `202612140001_stage2_security`.

Do not regenerate, overwrite, delete or mark this migration as applied simply to clear an error. For a fresh disposable database, run `npx prisma migrate deploy` and verify the resulting schema against `prisma/schema.prisma` using the drift command in section 4. If the baseline needs to be regenerated in a future repository change, use `npm run db:baseline` from `boostora-api/` only after reviewing why the committed baseline is invalid and compare the generated SQL against the existing migration before replacing anything.

## 4. Blank database verification (staging first)

Use an empty disposable PostgreSQL database and a separate shadow database. From `boostora-api/`:

```bash
npm ci
npx prisma validate
npx prisma generate
npx prisma migrate deploy
npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$SHADOW_DATABASE_URL" --exit-code
```

The final command must exit with code `0` and report no schema difference. A non-zero exit is a blocker; do not deploy. `SHADOW_DATABASE_URL` must point to a disposable database that Prisma can create/drop objects in. Never use the production database as the shadow database.

## 5. Existing database adoption

This procedure is for a database that already contains the core Boostora schema and may already have additive manual SQL from older stages. Back up first and run against staging before production.

1. Confirm the existing core schema matches `baseline-schema.prisma`. Review a Prisma schema diff before resolving the baseline; do not mark the baseline applied to an empty or unrelated database.
2. If the existing database genuinely contains the complete pre-Stage-2 baseline, mark only that baseline as already present:

   ```bash
   npx prisma migrate resolve --applied 0_init
   ```

3. Run `npx prisma migrate status` and compare the result with the actual database history. If an incremental migration's full effects were previously applied outside Prisma, reconcile its history only after verifying every object and data transformation it contains. Never mark a migration applied merely to silence an error.
4. Run:

   ```bash
   npx prisma migrate deploy
   ```

5. The `202612140008_reconcile_schema` migration uses guarded additive operations to cover legacy manual additions: notification pointers, terms fields, API keys, pay-in/provider event records, payout metadata, email outbox/provider events, notification preferences, admin 2FA, sessions, rate-limit buckets and uploaded-file storage metadata. It is designed to tolerate those columns/tables already existing. It does not delete or rewrite financial rows.
6. Rerun the blank-database drift command against staging after the migration chain has been applied.

The former `prisma/manual/*.sql` scripts are archived under `prisma/archive/manual-sql/` for historical reference only. Do not run the archived scripts; their schema changes are represented in the migration chain.

## 6. Post-deploy client-IP diagnostic

After every proxy, DNS or Render networking change, sign in as an administrator and call:

```http
GET /api/admin/diagnostics/client-ip
```

The response reports `clientIp` (`req.ip`), the raw `X-Forwarded-For` header, Express's `ips` chain and the configured `trustedProxyHops`. Compare the values with the known test client IP and your actual proxy chain. Do not expose this admin-only endpoint publicly or share its response with untrusted parties. If the IP is wrong, fix the proxy chain and `TRUST_PROXY_HOPS`; do not trust arbitrary forwarded headers by increasing the hop count.

## 7. Acceptance commands

Run from the repository root:

```bash
node scripts/qa-static.mjs
```

Run from `boostora-api/`:

```bash
npm run db:validate
npm run prisma:generate
npm run typecheck
npm test
npm run build
```

Run from `boostora-web/`:

```bash
npm run typecheck
npm test
npm run build
```

Then run the staging migration/diff and smoke checks. Static QA is structural only; it does not replace Prisma execution, database integration tests, HTTP tests, browser tests, security review or a real post-deploy client-IP diagnostic.


## Phase 3 security and financial controls

- Keep `ADMIN_2FA_REQUIRED=true`. A first administrator can sign in with password only to enrol at `/api/auth/admin/2fa/enroll` and confirm at `/api/auth/admin/2fa/confirm`; all other admin APIs remain blocked until enrolment is enabled.
- `ALLOW_ADMIN_WITHOUT_2FA=true` is emergency-only. Production refuses 2FA-off startup unless this override is explicitly enabled, and the process logs a warning every minute while the override is active.
- Manual deposits require a request by one administrator and a decision by a different administrator. High-value withdrawal payouts enforce independent approval and payout initiation by different administrators inside the locked payout-claim transaction; stuck-payout release also requires an administrator different from both prior actors. The relevant unit and PostgreSQL integration tests are present. Keep these controls covered by CI and verify the full workflow in staging before live money movement.
- Advertiser deposits remain held from withdrawal for `ADVERTISER_DEPOSIT_HOLD_DAYS` (default 14). Only completed deposits in the window are held; spending does not reduce the held-deposit sum.
- Bank accounts have a 48-hour default cooling-off period and must match at least two account-holder name tokens. Password changes create a 24-hour default withdrawal hold.
- Admin money actions require current-password confirmation in addition to admin 2FA.

## 8. Turnstile abuse protection (Phase 4)

Create a free Cloudflare Turnstile widget for the production web hostname. Set `TURNSTILE_SECRET_KEY` only on the API/worker services and set the public `NEXT_PUBLIC_TURNSTILE_SITE_KEY` on the web service. The API refuses production startup when the secret is missing. The web widget is required on registration, password-reset requests, verification-link resend and public contact; login shows it only after the account-level failed-password ceiling is reached. Keep the secret out of the web environment and source control.

## 9. Stage 6 runtime, webhook and file-purpose controls

- The API no longer accepts legacy browser Bearer JWTs. Browser sign-in uses the opaque HttpOnly session cookie. Advertiser API keys remain a separate `bst_...` credential for the public API. There is no `JWT_SECRET` environment variable.
- In production, `RUN_JOBS_IN_API=false`; the Render worker is the only recurring job runner. The API process continues to refresh platform settings so admin changes are reflected without restarting it. For a local API-only development session, `RUN_JOBS_IN_API=true` is the non-production default. Do not run the worker and API-local jobs together unless deliberately testing concurrency/idempotency.
- Invalid Korapay webhook signatures are counted in a bounded in-memory hourly counter and are not persisted as one `ProviderEvent` row per attacker-controlled payload. Only verified provider events are written to the event table.
- `UploadedFile.purpose` distinguishes `PROOF` from `SUPPORT`. New uploads receive the correct purpose at creation and attachment routes enforce it. Historical rows are backfilled only when their existing relationships identify one unambiguous purpose; ambiguous or unreferenced legacy uploads remain unclassified and must be uploaded again before attachment.
- The admin Connections panel reports configured provider selections, Korapay mode/live switch, storage/email provider, Turnstile configuration and whether admin 2FA is required. It never returns credentials.

Before launch, verify the committed baseline and all incremental migrations against an empty disposable database, run the schema-drift check, then run the API and web tests/typechecks/builds and complete Korapay sandbox checks. GitHub Actions run #91 on 20 December 2026 passed the configured API and web CI jobs. CI does not prove that the production Neon database is at the expected migration level, nor does it replace staging integration tests, real-browser QA or provider sandbox acceptance.
