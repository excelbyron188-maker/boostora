# Boostora Stage 6 — Screenshot storage, proof lifecycle and fraud management

This scope supersedes the original historical Stage 6 Core Business API scope below. The actual repository had progressed through later implementation records; Stage 6 work is based on the supplied Stage 5 archive and preserves the existing application.

## Implemented functionality
- Private Cloudinary storage adapter using authenticated image delivery.
- Local storage adapter retained for local development and legacy files.
- Server-side image signature detection, MIME validation, size limits, random opaque keys and SHA-256 fingerprints.
- Owner/admin-only screenshot retrieval through the Boostora API.
- Incoming Cloudinary image resize/quality optimization.
- Screenshot deletion after approval, rejection or cancellation.
- Shared-file protection while any submission remains pending.
- Orphan upload cleanup after `PROOF_ORPHAN_HOURS`.
- Scheduled cleanup sweep and manual `storage:sweep` command.
- Storage provider smoke test (`storage:check`).
- Rule-based fraud checks for reused screenshots, links, usernames, fast submissions, velocity, rejection patterns and shared IPs.
- Fraud flags, risk scoring, administrator review queue, flag resolution and earner restriction history.
- Admin review approval/rejection with reason codes, reward ledger processing, notification and audit logging.

## Stage 6 hardening in this delivery
- Cloudinary REST endpoints corrected for the `authenticated` delivery type.
- Added `UploadedFile.deletingAt` lease and additive migration `202612140006_stage6_proof_cleanup_concurrency`.
- Attachment and deletion now serialize on the same PostgreSQL UploadedFile row lock.
- Cleanup rechecks pending references under the row lock before claiming deletion.
- Failed and crashed cleanup attempts keep the asset blocked and become retryable after the five-minute lease; deletion remains idempotent.
- Completed submission proof-file references and provider metadata are cleared after successful deletion; SHA-256 fingerprints remain for duplicate detection.
- Support-ticket attachments are excluded from task-proof cleanup.

## Required backend environment
`STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`.

Set `STORAGE_PROVIDER=local` only for local development. Cloudinary credentials are backend-only.

## Verification
See repository root `README_STAGE_6_REPORT.md`. The structural QA (36/36) and syntax parse (299 TypeScript/TSX files, zero syntax errors) passed. Semantic builds, Vitest, Prisma/database migration, PostgreSQL race tests, live Cloudinary and browser walkthrough remain pending because dependency installation timed out and no database/provider credentials were available.
