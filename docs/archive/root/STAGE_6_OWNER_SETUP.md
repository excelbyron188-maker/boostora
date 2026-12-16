# Boostora Stage 6 — Owner setup (Cloudinary)

This is configuration only; do not edit application source code to connect Cloudinary.

## 1. Create the Cloudinary account
1. Sign in to the Cloudinary Console.
2. Open **Settings → API Keys** for the product environment you will use.
3. Copy the **Cloud name**, **API Key**, and **API Secret**.
4. Keep the API Secret private. Do not send it in chat, email, screenshots, frontend variables or GitHub.

## 2. Add backend environment variables
In the backend hosting service's private environment settings (Render → Boostora API service → Environment), add:

```env
STORAGE_PROVIDER=cloudinary
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
CLOUDINARY_FOLDER=boostora/proofs
```

All five variables belong to the **backend only**. Do not create `NEXT_PUBLIC_CLOUDINARY_API_SECRET` or add any Cloudinary secret to the Next.js frontend.

## 3. Apply the database migration
Back up the Neon database first. From `boostora-api` run:

```bash
npm ci
npm run prisma:generate
npm run db:deploy
```

The Stage 6 migration adds the `UploadedFile.deletingAt` lease field and its index. It is additive; it does not drop or rewrite existing user, submission, ledger or campaign data.

## 4. Verify Cloudinary connectivity
With the backend environment loaded and the API service restarted, run from `boostora-api`:

```bash
npm run storage:check
```

This test uploads a tiny test image, reads it back through the authenticated download API, deletes it, and verifies it is no longer available. It does not create a Boostora submission or touch customer evidence.

## 5. Verify the end-to-end proof lifecycle
Use a test earner and a test task:
1. Start a task and upload a PNG/JPEG/WebP proof.
2. Sign in as an administrator and open the review queue.
3. Confirm the screenshot is visible to the earner and administrator only.
4. Approve or reject the submission.
5. Confirm the API returns HTTP 410 for the deleted screenshot.
6. Confirm the submission, review decision, rejection reason (if any), reward ledger entry and audit history remain.
7. Confirm the SHA-256 fingerprint remains in the submission/file tombstone for fraud detection.

A screenshot shared by another still-pending submission is retained until every pending review using it is complete.

## 6. Storage and cleanup commands
- `npm run storage:check` — real Cloudinary upload/read/delete smoke test.
- `npm run storage:sweep` — run the orphan/reviewed-proof cleanup once.
- The API also runs the cleanup sweep periodically. Failed provider deletions stay blocked from reads/attachments and are retried; an interrupted deletion lease is reclaimable after five minutes.

## Troubleshooting
- **Missing Cloudinary config:** check the five backend variables and restart the API.
- **Invalid signature:** ensure Cloud name, API Key and API Secret are from the same Cloudinary product environment; copy the API Secret exactly.
- **404 during read:** confirm the asset exists and is in the `authenticated` delivery type.
- **Temporary storage failure:** do not manually delete database rows. The cleanup worker retries provider deletion.
- **Local development:** set `STORAGE_PROVIDER=local` in the local backend `.env`; production should use Cloudinary.

Do not enable real task rewards or real advertiser campaigns solely to test image storage. Use controlled test accounts and test tasks.
