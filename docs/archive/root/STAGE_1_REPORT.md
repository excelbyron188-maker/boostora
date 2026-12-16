# Boostora — Stage 1 report: audit, repair, technical foundation

## Verdict: Stage 1 is NOT complete
Stage 1 requires installs, Prisma validation and generation, typechecks, tests, builds and migration tests. This build environment has **no internet** (npm returned `ENOTFOUND` for every package) and **no PostgreSQL**, so none of those could run. The unit tests, typechecks and builds were last reported passing in Stage 43 (frontend only). I did not re-run them and do not claim them.

What follows is exactly what was done and what is still open. The remaining items need roughly 10 minutes on your laptop, with the commands in `SETUP_ON_LAPTOP.md`.

## Real project state
- Real root folder is `Boostora_Stage_24/` although the archive is named Stage 43. The docs are Stage 43.
- Backend: Express 4 + TypeScript + Prisma 6, 72 source files, 20 route modules, 18 test files, 28 models, 23 enums.
- Frontend: Next.js 15 + React 19 + Tailwind, 187 source files, 19 test files.
- No `prisma/migrations` folder; three hand-written SQL patches in `prisma/manual/`.

## Checks actually executed (static only)
| Check | Result |
|---|---|
| All 296 TS/TSX files parse (TypeScript syntax check) | Pass, 0 errors |
| Every relative and `@/` import resolves to a real file | Pass, 0 broken |
| Every third-party package imported by backend is in `package.json` | Pass |
| Schema: relation types exist, `fields:` columns exist, each relation has a back-reference | Pass, 0 problems |
| Schema has no Float/Decimal money fields (kobo integers) | Pass |
| Manual SQL (stage32/41/42) columns and `ApiKey` table are present in schema | Pass, schema already includes them |
| All `$queryRaw`/`$executeRaw` use tagged templates (parameterised) | Pass, no `Unsafe` variants |
| `npm run qa:static` | 26/26 pass, 1 warning (no migrations) |
| `npm ci`, `prisma validate/generate`, typechecks, vitest, builds, migrations, `npm audit` | **Not run (no network/DB)** |

## Changes made
- Removed `docker-compose.yml`; setup docs rewritten for Neon, no Docker or WSL2.
- Removed a stray root `.npmrc` (`PLAYWRIGHT_BROWSERS_PATH=/opt/...`), a sandbox leftover that does not belong in your project.
- Removed committed `tsconfig.tsbuildinfo`; added a root `.gitignore` (env files, node_modules, uploads, builds).
- `.env.example` now shows a Neon connection string.
- Backend `package.json`: added `db:validate`, `db:baseline`, `db:deploy`, `db:status`, `check`; `engines.node >= 20` on both apps. No dependency versions changed, so both lockfiles stay valid.
- New `scripts/make-baseline.mjs`: generates the baseline migration from the schema with Prisma itself (no database needed), instead of me hand-writing SQL I could not test.

## Defects and risks found (not hidden)
1. **No migration history.** Needs `npm run db:baseline` on your laptop (open).
2. **`@types/express` 5 with Express 4 runtime** (lockfile: express 4.22.3, @types/express 5.0.6). Likely to cause a few typecheck errors. I could not change it offline without breaking the lockfile. Fix on your laptop: `npm install -D @types/express@^4.17.21`, then `npm run typecheck`. Open.
3. **Backend tests are not typechecked** (`tsconfig` only includes `src`). Low risk; address in Stage 10.
4. **Backend typecheck has never been run** in any stage (Stage 43 said so). Expect a few small errors.
5. Stage 2 items confirmed present in code (not fixed here, by design): login token kept in browser storage via `tokenStore`; login throttle and rate limiter are in-process (`Map`), so they do not work across instances; Neon pooled vs direct URLs not yet split (`directUrl` not added, to avoid an untested schema change).

## Feature inventory (from code and docs, not from running the app)
- Present in code, unverified by execution: registration/verification/login/reset, earner tasks/proofs/wallet/withdrawal requests/referrals/social accounts/support, advertiser campaigns/refunds/wallet/API keys, admin users/review/fraud/withdrawals/campaigns/reports/settings/audit, public API v1, Cloudinary storage adapter, local storage adapter.
- Deliberately not connected (later stages): Korapay pay-ins and payouts, Resend email (console only), background jobs, admin 2FA, persistent rate limiting.
- Not yet inspected line by line: business logic inside `financial.ts`, `campaign-funds.ts`, `submission-review.ts`. Needs a proper review in Stage 2/3 with a database to test against.

## Finish Stage 1 on your laptop
```
cd boostora-api
npm install
npm install -D @types/express@^4.17.21
npx prisma generate
npm run db:validate
npm run typecheck
npm test
npm run db:baseline
```
Then in `boostora-web`: `npm install`, `npm run typecheck`, `npm test`, `npm run build`. Send me any errors and I will fix them before Stage 2.

## Fresh database path (planned, untested)
Use a new empty Neon database: `npx prisma migrate deploy`, then `npm run db:seed`.

## Existing database upgrade path (planned, untested)
1. **Back up first.** Easiest: in Neon create a branch of your database (instant copy). Or `pg_dump "$DIRECT_URL" -Fc -f backup.dump`; restore with `pg_restore --clean --no-owner -d "$TARGET_URL" backup.dump`.
2. Run any file in `prisma/manual/` you have not run (stage32, stage41, stage42). Safe to repeat except stage32, which has no `IF NOT EXISTS`.
3. Check that your schema matches: `npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script` should print nothing but a comment. If it prints SQL, send it to me.
4. Mark the baseline as already applied: `npx prisma migrate resolve --applied 0_init`, then `npx prisma migrate status`.
If you already ran `migrate dev --name init` earlier on your laptop, you have your own `prisma/migrations` folder. Keep it, skip `db:baseline`, and send it to me.

## Acceptance criteria
| Criterion | Status |
|---|---|
| Both apps install | Not verified |
| No TypeScript errors | Not verified (backend never run) |
| Prisma schema validates | Not verified (structure checked statically) |
| Fresh-database migration works | Not verified, baseline not yet generated |
| Upgrade path documented | Documented, untested |
| Existing tests run | Not verified this session |
| Frontend/backend production builds | Not verified |
| No Docker requirement | **Pass** |
| Existing functionality preserved | Pass (no source logic changed) |

## External items still needed
None for Stage 1 beyond a Neon database. Korapay, Resend and Cloudinary credentials come in later stages.
