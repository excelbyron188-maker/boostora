# Boostora — Stage 6 implementation report
Date: 2026-12-14

## Scope
Complete secure screenshot storage, task-proof handling, review cleanup, duplicate-evidence retention, rule-based fraud monitoring, administrator review and storage operations. This continues the supplied Stage 5 codebase; it does not replace the application.

## Existing functionality preserved
The source archive already contained the Stage 42 Cloudinary provider, local-storage adapter, upload routes, SHA-256 fingerprints, task proof forms, proof image component, fraud rules, administrator review/fraud routes, storage health check and periodic cleanup. Those systems were retained and hardened.

## Changes made in this pass

### 1. Cloudinary REST API corrections
- Authenticated uploads now use Cloudinary's documented REST route `/image/authenticated/upload`; the delivery type is part of the REST endpoint path, not an upload form field.
- Authenticated deletion now uses `/image/authenticated/destroy`; the delivery type is part of the REST endpoint path, not a signed form field.
- The authenticated download continues to use Cloudinary's signed `/image/download` endpoint with `type=authenticated`.
- API secret remains server-side and is used only for signatures.
- Updated provider tests to assert the documented routes and signature inputs.

### 2. Safe review-time deletion and attach/delete concurrency
- Added `UploadedFile.deletingAt` as a short-lived deletion lease.
- Added additive Prisma migration `202612140006_stage6_proof_cleanup_concurrency`.
- Task submission now obtains `SELECT ... FOR UPDATE` on the UploadedFile row before checking and attaching a screenshot.
- Cleanup obtains the same row lock, rechecks all references and pending submissions, then claims the deletion lease before calling Cloudinary/local storage.
- If attachment wins the lock, cleanup sees the new pending submission and keeps the image.
- If cleanup wins, it marks the image as deleting and the submission route rejects the stale upload; the earner must upload again.
- External provider deletion runs outside the database transaction.
- A failed delete keeps the asset blocked from reads/attachments; its lease can be reclaimed after five minutes by the next sweep. A crashed worker's lease is handled the same way. Provider deletion is treated idempotently.
- On successful deletion, completed TaskSubmission.proofFileKey references are cleared, the UploadedFile provider reference and file metadata are cleared, and the row remains as a minimal fingerprint tombstone.
- `TaskSubmission.proofFileHash` and `UploadedFile.sha256` are preserved for duplicate-evidence detection. Financial ledger, review decision, rejection reason, reviewer, timestamps and audit trail remain intact.
- Pending submissions and support-ticket attachments are never deleted.

### 3. Storage lifecycle and observability
- Earner/admin screenshot reads treat a file in deletion as unavailable.
- The scheduled 30-minute sweep and `npm run storage:sweep` remain available.
- `npm run storage:check` remains the real-account smoke test for upload, read, delete and verify-gone.
- Production `.env.example` selects `STORAGE_PROVIDER=cloudinary`; local development can explicitly set `STORAGE_PROVIDER=local`.
- Existing local files remain readable/deletable by their recorded provider until their own cleanup.

### 4. Fraud monitoring and review
Preserved and verified by source inspection:
- SHA-256 screenshot reuse across earners and tasks.
- Duplicate proof links and usernames.
- Unregistered social username checks when connected social accounts exist.
- Very fast submissions, per-earner submission velocity, repeated rejection ratios and shared IP patterns.
- Dedupe keys and risk scores.
- Admin review queue with risk filters/sorting.
- Fraud flag review, confirm/dismiss actions and resolution notes.
- Earner risk profile and controlled restrict/unrestrict workflow.
- Approval acknowledgement for open HIGH flags/restricted earners; confirmed fraud flags cannot be approved.
- Rejection reasons/codes, final resubmission blocks, ledger reward processing and audit events.
- Fraud flags are review signals; the rules do not automatically punish an earner.

## Files changed
- `boostora-api/prisma/schema.prisma`
- `boostora-api/prisma/migrations/202612140006_stage6_proof_cleanup_concurrency/migration.sql` (new)
- `boostora-api/src/lib/storage-rules.ts`
- `boostora-api/src/routes/tasks.routes.ts`
- `boostora-api/src/routes/uploads.routes.ts`
- `boostora-api/src/routes/admin-review.routes.ts`
- `boostora-api/src/services/proof-cleanup.ts`
- `boostora-api/src/integrations/providers/cloudinary-storage.ts`
- `boostora-api/tests/storage-rules.test.ts`
- `boostora-api/tests/cloudinary-storage.test.ts`
- `boostora-api/.env.example`
- `README_STAGE_6_REPORT.md` (new)
- `boostora-api/STAGE_6_SCOPE.md`

## Checks executed in this environment
| Check | Result |
|---|---|
| Existing dependency-free structural QA (`node ../scripts/qa-static.mjs`) | PASS — 42/42 |
| TypeScript/TSX syntax parse | PASS — 299 files parsed, zero syntax diagnostics |
| New pure cleanup/lease rules executed via Node transpile harness | PASS — 9/9 assertions |
| Cloudinary adapter mocked flow (authenticated upload, signed read, authenticated destroy, secret non-disclosure) | PASS — 5/5 assertions; mocked provider, not live Cloudinary |
| Archive/source inspection | PASS |
| New Prisma migration file and schema diff inspection | PASS by inspection |
| npm dependency install | BLOCKED — registry install timed out; partial `node_modules` only |
| Backend TypeScript semantic typecheck | NOT RUN — dependencies unavailable |
| Frontend TypeScript semantic typecheck | NOT RUN — dependencies unavailable |
| Vitest suite | NOT RUN — Vitest package unavailable |
| Prisma validate/generate/migrate | NOT RUN — Prisma CLI and PostgreSQL unavailable |
| PostgreSQL attach-vs-delete concurrency integration test | NOT RUN — PostgreSQL unavailable |
| Cloudinary live upload/read/delete | NOT RUN — owner credentials and external account unavailable |
| Browser walkthrough | NOT RUN — production dependencies/build unavailable |

The syntax parser checks syntax only. It does not replace `tsc`, Vitest, Prisma validation or a live database concurrency test.

## Owner configuration
Backend environment:
- `STORAGE_PROVIDER=cloudinary`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `CLOUDINARY_FOLDER=boostora/proofs`

Cloudinary API secret must only be stored in the backend service's private environment settings. Do not place it in `boostora-web`, a `NEXT_PUBLIC_*` variable, source control or this chat.

After the production database is backed up and the migration is deployed:
1. `npm run prisma:generate`
2. `npm run db:deploy`
3. `npm run storage:check`
4. Submit a test task proof, inspect it as admin, approve/reject it, and verify the image endpoint returns HTTP 410 afterwards.
5. Confirm the submission fingerprint remains available to fraud checks and the file's provider reference is cleared.

## Acceptance status
Implementation work in scope: **implemented in source**.
Structural QA and syntax parsing: **passed**.
Stage 6 acceptance: **NOT YET CERTIFIED** because full typechecks, unit/integration tests, PostgreSQL concurrency verification, Cloudinary account smoke test and browser walkthrough have not run.

No real credentials are included. No external service has been represented as tested.
