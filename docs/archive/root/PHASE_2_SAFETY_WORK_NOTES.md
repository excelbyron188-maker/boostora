# Boostora Phase 2 safety work — checkpoint notes

Scope: H2 migration/deployment safety, H5 production-domain/cookie/CORS safety, and M5 proxy/rate-limit safety. Existing project architecture is preserved.

## H5 changes added

- Production startup checks require HTTPS origin-only `FRONTEND_ORIGIN` and `API_URL` values that share a registrable domain, calculated with the Mozilla Public Suffix List including private suffixes.
- Production startup rejects `.onrender.com`, `.vercel.app`, `.netlify.app`, `.herokuapp.com` and `.pages.dev` hosts and directs the owner to configure custom domains.
- A bundled PSL data file is included at `boostora-api/src/lib/public-suffix-list.dat`; it should be refreshed from the official publicsuffix.org list periodically.
- CORS and cookie-authenticated state-changing requests allow only the exact configured `FRONTEND_ORIGIN`.
- Session cookies use the production `__Host-boostora_session` name and HttpOnly, Secure, SameSite=Lax, Path=/ attributes, with no Domain attribute.
- Added tests for multi-label and private public suffixes, managed hosting domains, exact CORS/cookie origin checks and cookie attributes.

## M5 changes added

- Added `TRUST_PROXY_HOPS` validation: integer 0–3, default 1. Render is explicitly configured to 1; Cloudflare in front of Render requires 2 only when it is an actual trusted proxy hop.
- Express now uses the configured numeric trust-proxy value in every environment. Local `.env.example` uses 0 because local development is directly connected.
- Replaced the global PostgreSQL-backed limiter with a per-process in-memory limiter at 1,200 requests/IP/minute, capped at 50,000 keys, fails closed for new keys at capacity, and is swept every 60 seconds.
- Kept the existing PostgreSQL-backed `rateLimit` middleware for sensitive endpoints. Added shared DB-backed limits for bank-account mutations and API-key revocation; existing login, registration, verification, password, withdrawal, upload, contact and public API limits remain.
- Added admin-only `GET /api/admin/diagnostics/client-ip`, returning `req.ip`, raw `X-Forwarded-For`, Express `req.ips`, and the configured proxy hop count.
- Added tests for in-memory limiter isolation, caps, cleanup, no SQL writes from global middleware, proxy hop parsing and Express forwarded-header behavior.

## H2 changes added / remaining blocker

- Added `202612140008_reconcile_schema/migration.sql` with guarded additive reconciliation for the legacy manual SQL objects/columns: UploadedFile, Notification, User terms, ApiKey, DepositIntent, ProviderEvent, Withdrawal payout metadata, EmailOutbox, EmailProviderEvent, NotificationPreference, AdminTwoFactor, AuthSession, RateLimitBucket and LoginFailureBucket.
- Archived the three old manual SQL scripts under `prisma/archive/manual-sql/`; they are historical only and must not be run again.
- Render migration ownership is API-only: API `preDeployCommand` runs `prisma migrate deploy`; worker has no migration command. Render sets `ADMIN_2FA_REQUIRED=true` and `TRUST_PROXY_HOPS=1`.
- Added root `DEPLOYMENT.md` with blank-database, existing-database, staging drift, Render, custom-domain and post-deploy IP diagnostic procedures.
- Expanded `scripts/qa-static.mjs` to enforce the migration, Render, environment, CORS, cookie, proxy and limiter requirements.
- **Not completed:** `prisma/migrations/0_init/migration.sql` is not present. It must be generated from `prisma/baseline-schema.prisma` using `npm run db:baseline` after the locked Prisma dependency is installed. The local environment has no installed Prisma CLI and no cached npm package; `npx --offline prisma@6.2.0 ...` failed with `ENOTCACHED`, and registry access timed out. No placeholder migration was created.

## Verification actually performed

- `node --check scripts/qa-static.mjs`: passed.
- `node scripts/qa-static.mjs`: **80/81 structural checks passed**. The sole failure is the missing generated `0_init` baseline migration. This is an expected blocker, not a pass.
- Prisma validation/generation, TypeScript typecheck, Vitest, SQL execution, blank-database migration, existing-database adoption, schema drift check, frontend checks and production builds: **not run** because dependencies are not installed and no disposable PostgreSQL/shadow database is connected.
- No production database, live provider, migration deployment or Render service was accessed or changed.

## Commands required to finish Phase 2

From `boostora-api/`:

```bash
npm ci
npm run db:baseline
npm run db:validate
npm run prisma:generate
npm run typecheck
npm test
npm run build
```

Then follow `DEPLOYMENT.md` to test `migrate deploy` and the zero-drift `migrate diff` against a blank disposable database and a staging copy of an existing database. Do not deploy until `0_init` exists, static QA is 80/80, and all required checks pass.
