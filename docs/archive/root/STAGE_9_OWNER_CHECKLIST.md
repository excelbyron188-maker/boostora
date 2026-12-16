# Boostora Stage 9 — Owner setup and verification checklist

This stage does not require Docker. Use Node.js 20+ and the supplied Neon PostgreSQL database.

## A. Before deployment

1. Install Node.js 20 LTS or newer.
2. Create separate Neon databases/branches for development and test. Do not use production for automated tests.
3. Keep `DATABASE_URL`, `JWT_SECRET`, `BANK_ENCRYPTION_KEY`, Korapay, Resend, and Cloudinary secrets private. Never put them in the web app's `NEXT_PUBLIC_*` variables or commit `.env` files.
4. In `boostora-api`, copy `.env.example` to `.env`. In `boostora-web`, copy `.env.example` to `.env.local`.
5. Generate secrets locally:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the first output for `JWT_SECRET`, the second for `BANK_ENCRYPTION_KEY`. Back up the encryption key securely and separately from the database; losing it makes encrypted bank account numbers unrecoverable.

## B. Install and verify locally

Backend terminal:

```bash
cd boostora-api
npm ci
npx prisma validate
npx prisma generate
npm run db:status
npm run typecheck
npm test
npm run build
npm run smoke
```

Before applying a new migration to any database containing data, take a backup and review the migration. For a disposable development database, apply committed migrations with:

```bash
npm run db:deploy
```

Do not use `prisma migrate dev` against production.

Frontend terminal:

```bash
cd boostora-web
npm ci
npm run typecheck
npm test
npm run build
```

Run the API with `npm run start` after building. Run the worker from `boostora-api` with `npm run worker`. For active development, use `npm run dev` for the API and `npm run dev` for the web app in separate terminals.

## C. Render service setup

Create services from the repository's `render.yaml` Blueprint:

- `boostora-api`: Node web service, root `boostora-api`.
- `boostora-worker`: Node background worker, root `boostora-api`; keep one instance initially.
- `boostora-web`: Node web service, root `boostora-web`.

The Blueprint intentionally disables automatic deploys. Review the service settings and environment values before the first deploy.

API and worker share the same server-side environment. Set:

- `DATABASE_URL`: Neon production connection string (runtime pooled URL where appropriate).
- `JWT_SECRET`: generated random 48-byte hex value.
- `BANK_ENCRYPTION_KEY`: generated random 32-byte hex value; preserve a secure backup.
- `FRONTEND_ORIGIN`: final HTTPS web origin.
- `API_URL`: final HTTPS API origin.
- `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` (and optional `EMAIL_REPLY_TO`) after verifying the sending domain.
- `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- `PAYMENT_PROVIDER=none` and `PAYOUT_PROVIDER=none` until Korapay sandbox testing is accepted.
- `KORAPAY_MODE=test`, `KORAPAY_SECRET_KEY` only when ready to test Korapay.
- Keep `KORAPAY_LIVE_ENABLED=false` until merchant approval and controlled live activation.
- Keep `ADMIN_2FA_REQUIRED=false` until all admins have enrolled and safely stored recovery codes; then enable it.

Web service public variables only:

- `NEXT_PUBLIC_API_URL`: public HTTPS API origin.
- `NEXT_PUBLIC_SITE_URL`: public HTTPS web origin.
- `NEXT_PUBLIC_EMAIL_DELIVERY=on` only after real Resend delivery is configured.
- `NEXT_PUBLIC_LEGAL_REVIEWED=yes` only after legal review is complete.

Never put database credentials, API secrets, encryption keys, or provider secrets in the web service.

## D. Deploy order

1. Create and back up the Neon production database.
2. Configure API and worker environment variables in Render.
3. Deploy the API. Its readiness health check is `/api/health/database`.
4. Confirm API health and migration status.
5. Deploy the worker and confirm it starts. Keep exactly one worker instance initially.
6. Configure web public variables and deploy the web service.
7. Configure custom domains and DNS in Render. Update origin variables after HTTPS is active.
8. Configure provider webhooks at `https://YOUR_API_DOMAIN/api/webhooks/korapay` and, if enabled, `https://YOUR_API_DOMAIN/api/webhooks/resend`.
9. Run sandbox tests and role-based browser walkthroughs before launch.

## E. External services and what the owner must supply

| Service | Owner action |
|---|---|
| Neon | Create databases/branches and provide connection strings in Render |
| Render | Connect GitHub repository, create Blueprint services, set secrets, deploy |
| Resend | Verify sender domain, create API key, configure webhook if desired |
| Cloudinary | Create account and provide cloud name/API key/API secret |
| Korapay | Obtain test credentials and merchant approval; configure webhook; only later obtain/activate live credentials |
| DNS/domain | Configure domain records and confirm HTTPS |
| Legal | Have Terms, Privacy and Cookie pages reviewed before marking legal review complete |

## F. Final verification commands

Backend:

```bash
npm run db:validate
npm run prisma:generate
npm run db:status
npm run typecheck
npm test
npm run build
npm run smoke
npm run storage:check
```

Web:

```bash
npm run typecheck
npm test
npm run build
```

Then verify:

- `GET https://YOUR_API_DOMAIN/api/health`
- `GET https://YOUR_API_DOMAIN/api/health/database`
- Email verification and password reset reach a real inbox.
- Cloudinary proof upload and private retrieval work.
- Worker logs show polling without repeated failures.
- Korapay test deposit and payout flows pass before enabling either provider in live mode.
- Earner, advertiser, and administrator browser walkthroughs pass.

Do not share credentials in chat. Enter them directly into local environment files or provider dashboards.
