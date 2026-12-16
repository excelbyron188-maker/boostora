-- Stage 6: prevent support evidence and task proof images from crossing workflows.
CREATE TYPE "UploadPurpose" AS ENUM ('PROOF', 'SUPPORT');
ALTER TABLE "UploadedFile" ADD COLUMN "purpose" "UploadPurpose";

-- Backfill only unambiguous historical attachments. Files previously used in both workflows remain NULL
-- and must be uploaded again rather than silently inheriting a potentially unsafe purpose.
UPDATE "UploadedFile" AS uf
SET "purpose" = 'PROOF'
WHERE uf."supportTicketId" IS NULL
  AND EXISTS (SELECT 1 FROM "TaskSubmission" AS ts WHERE ts."proofFileKey" = uf."key");

UPDATE "UploadedFile" AS uf
SET "purpose" = 'SUPPORT'
WHERE uf."supportTicketId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "TaskSubmission" AS ts WHERE ts."proofFileKey" = uf."key");

CREATE INDEX "UploadedFile_userId_purpose_createdAt_idx"
ON "UploadedFile"("userId", "purpose", "createdAt");
