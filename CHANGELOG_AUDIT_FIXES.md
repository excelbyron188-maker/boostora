# Audit-fix changelog

Each line records the Stage 6 remediation in this repository checkpoint. Earlier Phase 1–5 changes remain in the source tree and their focused tests; this changelog does not claim they were re-run during this handover.

- Removed legacy Bearer JWT browser authentication and `JWT_SECRET` configuration; cookie sessions remain in `boostora-api/src/middleware/auth.ts`, `boostora-api/src/config/env.ts`, and `boostora-api/src/lib/prod-checks.ts`; removed `boostora-api/src/lib/jwt.ts`.
- Made the dedicated worker the only production job runner; API-local jobs now require `RUN_JOBS_IN_API=true` (default only outside production) in `boostora-api/src/server.ts`, `boostora-api/src/worker.ts`, `boostora-api/src/config/env.ts`, and `render.yaml`.
- Replaced hard-coded integration statuses with secret-free live configuration reporting in `boostora-api/src/integrations/registry.ts`, `boostora-api/src/lib/integration-status.ts`, and `boostora-api/src/routes/admin-system.routes.ts`.
- Replaced per-payload invalid-signature `ProviderEvent` inserts with a bounded in-memory hourly counter in `boostora-api/src/lib/webhook-abuse.ts`, `boostora-api/src/services/korapay-deposits.ts`, and `boostora-api/src/services/korapay-payouts.ts`.
- Added `UploadPurpose` and the `202612150003_stage6_cleanup` migration; proof and support uploads/attachments are isolated in `boostora-api/src/routes/uploads.routes.ts`, `boostora-api/src/routes/tasks.routes.ts`, and `boostora-api/src/routes/support.routes.ts`.
- Updated cookie-session smoke login in `boostora-api/scripts/smoke.mjs`; removed obsolete JWT dependency metadata from `boostora-api/package.json` and `boostora-api/package-lock.json`.
- Consolidated owner-facing docs in `README.md`, `SETUP_ON_LAPTOP.md`, `DEPLOYMENT.md`, and `SECURITY.md`; historical stage reports are retained under `docs/archive/`.

## Migration rollback note

`202612150003_stage6_cleanup` adds a nullable `UploadedFile.purpose` enum column and an index. Rollback, if absolutely required, is: drop the index `UploadedFile_userId_purpose_createdAt_idx`, drop the `purpose` column, then drop the `UploadPurpose` enum. This removes the purpose classification and should only be done after application code has been rolled back. The backfilled values are not needed to preserve file bytes or financial data.

## Verification status

GitHub Actions CI run #91 for the `main` branch (20 December 2026) completed successfully. The workflow ran API Prisma validation/generation, typecheck, unit tests and build, plus web typecheck, unit tests and build. Dependency audits are configured as report-only and do not fail the workflow. The workflow does not run against a disposable PostgreSQL service, so staging migration/drift checks, end-to-end browser testing, live email delivery checks and Korapay sandbox acceptance remain separate pre-launch requirements.
- Enforced high-value payout dual approval inside the locked payout-claim transaction: payout initiator must differ from the recorded approver; high-value stuck-payout release also requires a different administrator from both approver and initiator (`boostora-api/src/services/korapay-payouts.ts`, `boostora-api/src/lib/payout-rules.ts`).
- Added unit and PostgreSQL integration coverage for same-admin refusal, different-admin initiation, missing historical approver attribution, and third-admin stuck-payout resolution (`boostora-api/tests/payout-rules.test.ts`, `boostora-api/tests/integration/critical-money-flows.integration.test.ts`).
- Corrected the admin setting description so it accurately describes the payout dual-approval rule (`boostora-api/src/lib/account-rules.ts`).
- Scoped administrator password step-up lockouts by administrator and client IP (`boostora-api/src/middleware/admin-step-up.ts`).
- Prevented global in-memory limiter capacity exhaustion from blocking all new clients; bounded-map pressure now evicts the oldest bucket and retains database-backed sensitive-route limits (`boostora-api/src/lib/rate-limit.ts`, `boostora-api/tests/rate-limit.test.ts`).
- Fixed a syntax error in the production security test suite (`boostora-api/tests/security.test.ts`).
- Fixed a duplicate top-level declaration that prevented the static QA script from starting (`scripts/qa-static.mjs`).
- Archived remaining legacy root stage reports and work notes under `docs/archive/root/`.
- Added a one-command pre-deployment runner for dependency installation, baseline generation, Prisma/type/unit/build checks, report-only npm audits, optional isolated PostgreSQL integration tests and static QA (`scripts/predeploy.sh`, `DEPLOYMENT.md`).
