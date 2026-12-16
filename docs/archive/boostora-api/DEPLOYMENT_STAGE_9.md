# Boostora Stage 9 — Render, Neon and operational deployment

This deployment preserves the Next.js + Express + Prisma + PostgreSQL architecture. It does **not** use Docker. Render runs three Node services: the Next.js web app, the Express API, and a dedicated background worker. Neon remains the managed PostgreSQL provider.

## 1. Service layout

| Render service | Root directory | Build | Start | Purpose |
|---|---|---|---|---|
| `boostora-web` | `boostora-web` | `npm ci && npm run build` | `npm run start` | Next.js web application |
| `boostora-api` | `boostora-api` | `npm ci && npx prisma generate && npm run build` | `npm run start` | Express API and webhooks |
| `boostora-worker` | `boostora-api` | `npm ci && npx prisma generate && npm run build` | `npm run worker` | Durable outbox, expiry, cleanup and reconciliation polling |

The root `render.yaml` is a Render Blueprint starting point. Review its service names before first creation. `autoDeploy` is disabled intentionally so a push does not automatically deploy unreviewed changes.

## 2. Neon database setup

1. Create separate Neon projects/branches for development, test and production. Never point automated tests at production.
2. Copy the production pooled connection string into `DATABASE_URL` for runtime. Use the direct (non-pooler) connection for schema migration commands if your Neon configuration requires it.
3. Keep `DATABASE_URL` server-side only. Do not add it to `boostora-web` or any `NEXT_PUBLIC_*` variable.
4. Back up production before applying a migration. Verify the migration status, apply migrations through Render's API pre-deploy command, and check the migration history after deployment.
5. Restore drills must use a separate database. Do not test restore procedures against the live database.

The schema currently uses Prisma's `DATABASE_URL`; there is no separate `DIRECT_URL` in the datasource. Do not invent one in Render until the Prisma datasource is intentionally updated and migrated.

## 3. Environment variables

### API and worker (same server-side environment)

| Variable | Purpose / source | Secret? | Required |
|---|---|---:|---|
| `NODE_ENV` | `production` on Render | No | Yes |
| `PORT` | Supplied by Render | No | Render runtime |
| `DATABASE_URL` | Neon connection details | Yes | Yes |
| `JWT_SECRET` | Generate random 48-byte hex secret | Yes | Yes |
| `BANK_ENCRYPTION_KEY` | Generate random 32-byte hex key; back up securely | Yes | Yes |
| `FRONTEND_ORIGIN` | Public HTTPS URL of `boostora-web` | No | Yes |
| `API_URL` | Public HTTPS URL of `boostora-api` | No | Yes |
| `EMAIL_PROVIDER` | `resend` when configured | No | Yes for live email |
| `RESEND_API_KEY` | Resend Dashboard → API Keys | Yes | Email delivery |
| `EMAIL_FROM` | Sender on a verified Resend domain | No | Email delivery |
| `EMAIL_REPLY_TO` | Optional support reply address | No | Optional |
| `RESEND_WEBHOOK_SECRET` | Optional Resend webhook signing secret | Yes | Optional webhook events |
| `STORAGE_PROVIDER` | `cloudinary` for production proofs | No | Yes |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary dashboard | No | Yes for proof uploads |
| `CLOUDINARY_API_KEY` | Cloudinary dashboard | Yes | Yes for proof uploads |
| `CLOUDINARY_API_SECRET` | Cloudinary dashboard | Yes | Yes for proof uploads |
| `KORAPAY_SECRET_KEY` | Korapay API configuration | Yes | Only when provider enabled |
| `KORAPAY_MODE` | `test` or `live` | No | Yes |
| `KORAPAY_LIVE_ENABLED` | Explicit live money-movement kill switch | No | Keep `false` until approval |
| `PAYMENT_PROVIDER` | `none` or `korapay` | No | Yes |
| `PAYOUT_PROVIDER` | `none` or `korapay` | No | Yes |
| `ADMIN_2FA_REQUIRED` | Set `true` after all admins enroll and store recovery codes | No | Launch control |
| `MIN_WITHDRAWAL_KOBO` | Minimum withdrawal in kobo | No | Optional default exists |
| `REFERRAL_EARNER_COMMISSION_BPS` | Earner commission in basis points | No | Optional default exists |
| `REFERRAL_ADVERTISER_COMMISSION_BPS` | Advertiser commission in basis points | No | Optional default exists |

Generate secrets locally (do not share them in chat):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"  # JWT_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"  # BANK_ENCRYPTION_KEY
```

The bank encryption key is not safely rotatable without a data re-encryption plan. Store a secure backup separately from Neon.

### Frontend (public values only)

| Variable | Purpose | Secret? |
|---|---|---:|
| `NEXT_PUBLIC_API_URL` | Public HTTPS API origin | No |
| `NEXT_PUBLIC_SITE_URL` | Public HTTPS web origin / sitemap | No |
| `NEXT_PUBLIC_EMAIL_DELIVERY` | `on` only after Resend is configured and verified | No |
| `NEXT_PUBLIC_LEGAL_REVIEWED` | `yes` only after legal pages are approved | No |

Never place database credentials, JWT secrets, Korapay keys, Resend keys, Cloudinary API secret or encryption keys in frontend variables.

## 4. Background worker

Run exactly one `boostora-worker` instance initially. The worker is a separate process, not an API instance timer. It polls durable PostgreSQL-backed state for:

- Email outbox delivery and retry (10 seconds).
- Expired hand-created tasks (5 minutes).
- Reviewed/orphaned proof cleanup (30 minutes).
- Korapay payout status reconciliation (5 minutes; never resubmits an uncertain payout).
- Runtime settings refresh (60 seconds).
- Expired sessions and throttle buckets (daily).

These operations resume after process restarts because their source records and retry/lease state are in PostgreSQL. Email outbox claims, proof deletion leases, and payout state checks are guarded by database updates/transactions. Keep one worker until a distributed worker lease/claim strategy has been load-tested. Do not scale this worker horizontally by simply increasing instance count.

## 5. Deploy sequence

1. Create the Neon production database and take a backup of any existing database.
2. Add the server-side environment values to the API and worker services. Ensure the worker and API use the same database and provider configuration.
3. Configure `FRONTEND_ORIGIN` and `API_URL` with HTTPS custom domains on the same registrable site (for example `https://app.example.com` and `https://api.example.com`). Do not use separate managed-hosting subdomains such as `*.onrender.com`; see the root `DEPLOYMENT.md` for DNS and same-site requirements.
4. Configure the API service health check as `/api/health/database`.
5. Deploy the API once and confirm database health before deploying the worker.
6. Deploy the worker and confirm its startup logs show the expected schedules.
7. Set `NEXT_PUBLIC_API_URL` to the API HTTPS URL and `NEXT_PUBLIC_SITE_URL` to the web HTTPS URL, then deploy the web service.
8. Configure the same-site custom domains and HTTPS in Render. Update `FRONTEND_ORIGIN`, `API_URL`, `NEXT_PUBLIC_API_URL`, and `NEXT_PUBLIC_SITE_URL` after custom domains are active. Follow the root `DEPLOYMENT.md` as the single source of truth.
9. Configure Korapay webhook at `https://YOUR_API_DOMAIN/api/webhooks/korapay` and Resend webhook at `https://YOUR_API_DOMAIN/api/webhooks/resend` if enabled.
10. Run the smoke and role-based browser walkthroughs before any public launch.

## 6. Database migrations and operational commands

From `boostora-api`:

```bash
npm ci
npx prisma validate
npx prisma generate
npm run db:status
npm run db:deploy
npm run typecheck
npm test
npm run build
npm run smoke
```

`db:deploy` applies committed Prisma migrations; do not use `prisma migrate dev` against production. The supplied Stage 8 report explicitly states that the Stage 8 migration has not yet been applied/verified against PostgreSQL. Do not declare database deployment complete until that has been tested against a disposable Neon branch and then the production backup is confirmed.

## 7. Health, logs and monitoring

- API liveness: `GET /api/health`.
- API database readiness: `GET /api/health/database` (used as Render health check).
- Inspect API logs for startup/configuration failures and webhook errors.
- Inspect worker logs for `email-outbox`, `proof-cleanup`, task expiry and payout reconciliation failures.
- Inspect admin email/deposit/withdrawal screens and the provider event records during sandbox verification.
- Alert on repeated worker failures, failed email deliveries, unresolved payout outcomes, proof deletion failures and database connection errors.

Render service logs are not a replacement for an external alerting/retention system. Configure log drains/alerts in the Render account if longer retention or paging is required.

## 8. Backups and restore

Use Neon point-in-time restore/branching according to the selected plan. Before a production migration, create a recoverable backup/branch. Periodically restore to a separate verification branch and run `prisma migrate status`, health checks and read-only financial reconciliation. Keep encryption secrets backed up independently. A database backup without `BANK_ENCRYPTION_KEY` cannot recover encrypted bank account numbers.

## 9. Launch controls and external dependencies

- Keep Korapay pay-ins and payouts disabled (`PAYMENT_PROVIDER=none`, `PAYOUT_PROVIDER=none`) until sandbox tests pass.
- Keep `KORAPAY_LIVE_ENABLED=false` until business/merchant approval, webhook verification and controlled live activation.
- Set `ADMIN_2FA_REQUIRED=true` only after every administrator has enrolled and safely stored backup codes.
- Verify the Resend sender domain before enabling email delivery.
- Configure Cloudinary private storage and run `npm run storage:check` before accepting real evidence uploads.
- Legal review is still required before setting `NEXT_PUBLIC_LEGAL_REVIEWED=yes`.
- Confirm referral commission rates in Admin Settings; the Stage 8 report calls the current 10% earner and 5% advertiser rates placeholders.

## 10. Known Stage 9 limits

The worker separates recurring operations from the API process and polls durable database records, but this delivery does not introduce a general-purpose arbitrary job queue or a worker dashboard/dead-letter UI. Current scheduled tasks are fixed, idempotent service sweeps. The worker is intended to run as one Render background worker. Provider delivery, payment and payout success still require owner credentials and sandbox tests.
