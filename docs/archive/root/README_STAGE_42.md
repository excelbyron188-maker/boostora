# Boostora — Stage 42: Cloudinary screenshot storage and automatic cleanup

## What I found first
- **Cloudinary:** not in the project. Screenshots were saved on the server's disk (`UPLOAD_DIR`).
- **Deleting after review:** did not exist. Approving or rejecting a task never removed its screenshot, so storage only ever grew.

## What was added
1. **Cloudinary storage** (`STORAGE_PROVIDER=cloudinary`). Screenshots go to a private `authenticated` folder, so there is no public link to any screenshot. They are shrunk on arrival (longest side 1600px, automatic quality). The browser still only talks to the Boostora API: `/api/uploads/:key` checks that you are the owner or an admin, then reads the image from Cloudinary with a signed request. Works with plain HTTPS calls, so there is **no new npm package**. `local` stays the default, so nothing changes until you switch it on.
2. **Delete after review.** As soon as an admin **approves or rejects** a task (either review screen) or an earner **cancels** a submission, the screenshot is deleted from storage (Cloudinary also clears its CDN copy).
   - A screenshot is kept while any other submission using the same file is still waiting for review.
   - If Cloudinary is down at that moment, the review still succeeds and the delete is retried by the cleanup job.
3. **Cleanup job** (every 30 minutes, or `npm run storage:sweep`). It deletes screenshots of finished reviews that were missed, **including the ones already on your server from before this stage**, and uploads that were never submitted after `PROOF_ORPHAN_HOURS` (default 24). Anything waiting for review is never touched.
4. **Screens.** A deleted screenshot shows "Screenshot deleted after review" for the earner (task history) and the admin, instead of a broken image.
5. **`npm run storage:check`**: saves, reads, deletes and confirms a tiny test image with your real settings. Run it once after configuring Cloudinary.

## What is deliberately NOT deleted
The task and submission **records** stay. They are a few bytes of text, but the wallet ledger (`TASK-<id>`), advertiser campaign books, referral commissions, audit log, attempt limits and the duplicate-proof check all depend on them. Duplicate detection keeps working after the image is gone because it uses the stored SHA-256 fingerprint, not the image.

## Set up Cloudinary
1. Cloudinary dashboard → Settings → API Keys: copy the **cloud name**, **API key**, **API secret**.
2. In the backend `.env` (never in the frontend, never in Git):
```
STORAGE_PROVIDER=cloudinary
CLOUDINARY_CLOUD_NAME="..."
CLOUDINARY_API_KEY="..."
CLOUDINARY_API_SECRET="..."
```
3. Existing database: run `boostora-api/prisma/manual/stage42_cloudinary_storage.sql` (additive; rollback is in its first lines). A fresh database gets it from `prisma migrate dev`.
4. `npm run storage:check`, then restart the API.
Screenshots already saved on the server stay readable until the cleanup job removes the reviewed ones; files uploaded from now on go to Cloudinary.

## Database change (additive only)
`UploadedFile.storage` (default `local`), `UploadedFile.storageRef`, `UploadedFile.deletedAt`, and an index on `deletedAt`.

## Files
New: `lib/storage-rules.ts`, `integrations/providers/local-storage.ts`, `integrations/providers/cloudinary-storage.ts`, `services/proof-cleanup.ts`, `scripts/storage-check.ts`, `scripts/sweep-proofs.ts`, `prisma/manual/stage42_cloudinary_storage.sql`, tests `storage-rules.test.ts`, `cloudinary-storage.test.ts`.
Modified: `config/env.ts`, `.env.example`, `package.json` (two scripts), `prisma/schema.prisma`, `integrations/contracts.ts`, `integrations/registry.ts`, `routes/uploads.routes.ts`, `routes/tasks.routes.ts` (submit and cancel), `services/submission-review.ts`, `routes/admin-review.routes.ts`, `server.ts`; web `components/earner/proof-image.tsx`, `app/admin/review/[id]/page.tsx`.

## Checks executed
| Check | Result |
|---|---|
| New unit tests (storage rules 8, Cloudinary provider 4) on a minimal stand-in runner | 12 of 12 passed. Includes the signature example from Cloudinary's own documentation |
| Cleanup logic against an in-memory database and storage (approve, reject, cancel, shared file, failed delete then retry, paging, old/new/pending files) | 13 of 13 scenarios passed |
| TypeScript strict typecheck of the new pure modules and both providers | Passed |
| Syntax parse of every other touched backend and frontend file | Passed |
| **Real Cloudinary upload, read and delete** | **Not run** (no network or account in the build environment). Run `npm run storage:check` |
| Prisma generate/migrate, full backend and web typecheck, build, real Vitest, requests against a running server and database | **Not run** (no registry or PostgreSQL here). Part of the still-outstanding Stage 25A |

## Known limitations
- Cloudinary's free plan has limits on storage, bandwidth and transformations. This design keeps storage near zero (only unreviewed screenshots exist), but each review view downloads the image once through your server.
- Once deleted, an admin can no longer look at an old screenshot (for example to settle a dispute). The fingerprint, reason, reviewer and audit trail remain. If you want a short grace period before deletion, that is a small change.
- The Privacy page still says only "the proof you upload, such as screenshots". You may want to add that screenshots are deleted after review.
- The download endpoint I use to read private images is from Cloudinary's documented API; `storage:check` is how to confirm it with your account.
