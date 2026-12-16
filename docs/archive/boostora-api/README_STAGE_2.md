# Boostora — Stage 2 security and authentication implementation

## Implemented in source

- Browser authentication now uses server-managed opaque sessions in an `HttpOnly`, `SameSite=Lax` cookie. Production uses the `__Host-` cookie prefix, `Secure`, and `Path=/` with no `Domain` attribute.
- Only SHA-256 hashes of session tokens are stored in PostgreSQL. Sessions can be revoked individually or in bulk; password changes revoke all existing sessions and issue a new session to the current browser.
- Authentication middleware accepts the new cookie sessions and temporarily retains legacy Bearer JWT support for external/older clients. New browser login responses do not contain an authentication token.
- Cookie-authenticated unsafe requests require the exact configured `Origin` (`FRONTEND_ORIGIN`); CORS allows credentials only for that configured origin. `SameSite=Lax` is an additional CSRF defense.
- Login failures and all existing named API rate limits now use atomic PostgreSQL fixed-window counters, shared across backend instances. In-memory helper functions remain only for deterministic unit tests/compatibility; request middleware does not use them.
- Administrator TOTP enrollment, verification, anti-replay step checks, hashed single-use backup codes and status endpoints are implemented. TOTP secrets are encrypted at rest using the existing 32-byte `BANK_ENCRYPTION_KEY`.
- The login form accepts an authenticator code or backup code. `ADMIN_2FA_REQUIRED=true` prevents administrators without enrolled TOTP from signing in; set this only after every administrator has enrolled and stored their recovery codes.
- Expired/revoked sessions and expired rate-limit/login-failure buckets are cleaned up by a periodic database cleanup task.

## Database migration and preservation

Stage 1 had no migration history. To avoid generating a baseline that accidentally includes the Stage 2 tables and then trying to create those tables twice, `prisma/baseline-schema.prisma` preserves the exact pre-Stage-2 schema from the supplied archive. `npm run db:baseline` now generates `0_init` from that snapshot. The additive Stage 2 migration is `prisma/migrations/202612140001_stage2_security/migration.sql`.

### Existing database (after taking a verified backup)

1. Install dependencies and generate Prisma Client.
2. Run `npm run db:baseline` to generate the pre-Stage-2 baseline SQL.
3. Review the generated `prisma/migrations/0_init/migration.sql` against the existing database schema.
4. Mark only the baseline as applied: `npx prisma migrate resolve --applied 0_init`.
5. Run `npm run db:deploy` to apply the additive Stage 2 migration.
6. Run `npm run db:status` and verify there are no pending migrations.

Do not run this against production until the baseline diff has been reviewed and a restorable backup has been verified. If the database already has a migration history, preserve it and reconcile instead of creating a second baseline.

### Fresh database

1. Run `npm run db:baseline` to generate the baseline from the archived pre-Stage-2 schema snapshot.
2. Run `npm run db:deploy`. This creates the existing application schema from `0_init`, then applies the Stage 2 security migration.
3. Run `npm run db:seed` if seed data is required.

## Deployment configuration

- Configure frontend and API on the same registrable site (for example `app.example.com` and `api.example.com`) so browser cookie policies permit the API's `SameSite=Lax` cookie. Separate default hosting domains can be treated as third-party contexts by browsers and may block cookies.
- Set `FRONTEND_ORIGIN` to the exact HTTPS frontend origin.
- Set `ADMIN_2FA_REQUIRED=false` during controlled enrollment. Each administrator signs in, opens Admin → Settings → Admin security, enrolls an authenticator app, confirms a current six-digit code, and saves all ten backup codes. After all administrators have completed enrollment, set `ADMIN_2FA_REQUIRED=true` and redeploy.
- Back up `BANK_ENCRYPTION_KEY` securely. Loss of this key makes encrypted bank account data and administrator TOTP secrets unreadable.

## Security limitations / compatibility

- Legacy Bearer JWT authentication remains temporarily accepted by the API to avoid breaking older integrations. It is not used by the updated browser client. Remove legacy Bearer support after all non-browser clients are migrated.
- The origin-based CSRF defense requires browser state-changing requests to include the exact frontend `Origin`; it is not a replacement for validating the deployment's domain topology. The API must not be exposed behind a permissive proxy that rewrites Origin.
- Administrators can regenerate backup codes after re-entering their password and a valid authenticator or unused backup code. If both authenticator and backup codes are lost, the owner has an interactive, server-console-only break-glass script: `ALLOW_ADMIN_2FA_RECOVERY=true npm run admin:2fa-recovery -- admin@example.com`. It requires a reason and exact email confirmation, deletes the factor, revokes all sessions, and writes an audit record with no actor. Temporarily set `ADMIN_2FA_REQUIRED=false` for the administrator to sign in and enroll again, then restore it to true. Never expose this script as an HTTP endpoint.
- This environment did not have installed npm dependencies or a PostgreSQL server. Prisma generation, migration execution, TypeScript checks, automated test runner, builds and live browser tests remain unverified until run in an environment with dependencies and a disposable PostgreSQL database.
