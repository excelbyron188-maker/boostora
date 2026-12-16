# Boostora — first run on your laptop (no Docker, no WSL2)

You need: **Node.js 20 or newer** (https://nodejs.org, choose LTS) and a free **Neon** account (https://neon.tech).

## 1. Database (Neon)
1. In Neon create a project. Inside it make **two databases or branches**: one called `dev`, one called `shadow` (Prisma uses a spare one while creating migrations).
2. Open *Connection Details*, turn **off** "Connection pooling", and copy the connection string. It looks like `postgresql://user:password@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`.

## 2. Backend (`boostora-api`)
```
cd boostora-api
cp .env.example .env
```
Open `.env` and set `DATABASE_URL` (the Neon string) and `BANK_ENCRYPTION_KEY`. Generate the encryption key with:  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

```
npm ci
npm run db:validate
npm run db:baseline          # generates 0_init from baseline-schema.prisma; no DB connection is used
npx prisma generate
npm run typecheck
npm test
```

### Create the database tables (first time only — use an EMPTY disposable Neon dev database)
```
# If db:baseline already reports that 0_init exists, do not delete or regenerate it.
npx prisma migrate deploy    # applies 0_init first, then all later migrations
npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$SHADOW_DATABASE_URL" --exit-code
# Must exit 0 and report no schema difference before proceeding.
npm run db:seed              # starter prices and FAQs (safe to repeat)
npm run admin:create -- you@example.com yourusername
npm run dev                  # API on http://localhost:4000
```
After generation, inspect `boostora-api/prisma/migrations/0_init/migration.sql`, confirm it creates the core tables (`User`, `Task`, `Campaign`, `Withdrawal`, `WalletTransaction`), and commit the complete `prisma/migrations` folder. Do not use this blank-database procedure against an existing database; follow the Existing database adoption section in `DEPLOYMENT.md`.

## 3. Frontend (`boostora-web`), second terminal
```
cd boostora-web
cp .env.example .env.local
npm install
npm run typecheck
npm test
npm run build        # needs internet once, to download the Inter font
npm run dev          # http://localhost:3000
```

## 4. Try it
Sign in at http://localhost:3000/login with the admin you created. If you set `EMAIL_PROVIDER=console` in backend `.env` during local development, verification/reset links print in the API terminal (never in production). Otherwise email jobs remain queued until Resend credentials are configured. For a local test admin, use `npm run user:activate -- their@email.com`.

## If your database already has tables from an older stage, do not run `migrate deploy` first. Back up, then follow the "Existing database adoption" procedure in `DEPLOYMENT.md`.

## Stage 5 — activate Resend email delivery

1. Create a Resend account at https://resend.com.
2. In Resend, add the domain you own under **Domains** and publish the exact DNS records Resend provides (including SPF/DKIM). Wait until Resend shows the domain as verified.
3. Create an API key under **API Keys**. Keep it private.
4. In the backend `.env` (never the frontend `.env`), set:

   ```dotenv
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_your_private_key
   EMAIL_FROM="Boostora <notifications@your-verified-domain.com>"
   EMAIL_REPLY_TO=support@your-domain.com
   SUPPORT_EMAIL=support@your-domain.com
   RESEND_WEBHOOK_SECRET=whsec_your_signing_secret
   ```

   `EMAIL_FROM` must use the verified sender domain. `EMAIL_REPLY_TO` and `SUPPORT_EMAIL` are optional, but setting the support address enables staff emails for new tickets, customer replies and contact form submissions.
5. Apply migrations with `npm run db:deploy` from `boostora-api` after confirming `DATABASE_URL` points to the intended database.
6. Start/restart the backend. The dedicated worker polls the PostgreSQL outbox every 10 seconds. In local single-process development, `RUN_JOBS_IN_API=true` (the default outside production) lets the API run the same jobs; leave it `false` in production so only the Render worker runs them. The admin can inspect delivery and retry failed messages under **Admin → Email delivery**.
6a. In Resend → Webhooks, create `https://YOUR_PUBLIC_API_DOMAIN/api/webhooks/resend`, subscribe to `email.delivered`, `email.bounced`, `email.complained` and `email.delivery_delayed`, then paste its signing secret into `RESEND_WEBHOOK_SECRET`. Without this optional webhook, Boostora records provider acceptance as SENT but cannot independently confirm inbox delivery.
7. Test registration verification, password reset, support ticket receipt and a wallet/withdrawal notification using an inbox you control. Check Resend's Logs and Boostora's email-outbox screen. A queued message is not a delivered message.

The backend example selects `EMAIL_PROVIDER=resend` by default, but sending stays disabled until a valid `RESEND_API_KEY` and verified `EMAIL_FROM` are configured. `RESEND_API_KEY` must never be set as a `NEXT_PUBLIC_*` variable or in the frontend deployment.

## Stage 6 runtime and upload isolation

Browser sign-in uses the API's HttpOnly opaque session cookie; there is no legacy JWT login token or `JWT_SECRET` to configure. The API process refreshes admin settings, while the dedicated worker owns recurring production jobs. Proof images and support evidence are stored with separate purposes; historical files whose purpose cannot be determined safely must be uploaded again.
