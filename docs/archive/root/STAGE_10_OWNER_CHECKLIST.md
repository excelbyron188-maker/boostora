# Boostora Stage 10 — Owner Checklist

This is the final owner-side verification list. Complete it with test accounts and test-mode providers before public launch.

## 1. Install and run checks

- [ ] Install Node.js 20 or newer.
- [ ] In `boostora-api`, run `npm ci`.
- [ ] Run `npm run db:validate`, `npm run prisma:generate`, `npm run typecheck`, `npm test`, and `npm run build`.
- [ ] In `boostora-web`, run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.
- [ ] Run `npm audit` in both package folders; review and resolve or document high/critical findings.

## 2. Test database and API

- [ ] Create a separate Neon test database/branch.
- [ ] Set the test `DATABASE_URL` locally; never use the production database for smoke tests.
- [ ] Run `npm run db:deploy` and `npm run db:status` in the API folder.
- [ ] Start the API and run `npm run smoke`.
- [ ] Test registration, verification, login/logout, password reset, role restrictions and session revocation.
- [ ] Test admin TOTP enrollment, backup codes and required-2FA mode.

## 3. Test external providers in sandbox

- [ ] Resend: verified sender/domain, verification email, password reset, notification, bounce/delivery webhook.
- [ ] Cloudinary: private proof upload, authenticated retrieval, deletion and cleanup.
- [ ] Korapay: test deposits, duplicate/invalid webhook handling, test payouts, provider reconciliation and failure/timeout paths.
- [ ] Confirm the database ledger matches every test transaction exactly once.

## 4. Production settings — only after sandbox acceptance

- [ ] Create separate production Neon database and take a backup before first migration.
- [ ] Configure Render API, worker and web services using `render.yaml`.
- [ ] Set all server secrets only in Render API/worker environment settings.
- [ ] Enroll every admin in TOTP, save backup codes safely, then set `ADMIN_2FA_REQUIRED=true`.
- [ ] Keep `KORAPAY_LIVE_ENABLED=false` until explicit provider approval and final owner decision.
- [ ] Keep pay-in/payout providers disabled until the business is ready to accept real money.
- [ ] Keep `NEXT_PUBLIC_LEGAL_REVIEWED=no` until legal review is complete.
- [ ] Verify HTTPS, custom domains, CORS origin, API health and worker health.
- [ ] Test database backup restoration and separately back up `BANK_ENCRYPTION_KEY`.

## 5. Final sign-off

- [ ] All builds, typechecks and automated tests pass.
- [ ] All migrations apply cleanly and database status is up to date.
- [ ] Financial end-to-end tests pass in provider sandbox.
- [ ] Security and role-boundary tests pass.
- [ ] Monitoring, support contacts, backup and incident-response ownership are assigned.
- [ ] Record date, tester and evidence for each completed acceptance check.

**Do not enable live money movement just because the site deploys successfully.** Deployment success is not proof that financial operations are safe.
