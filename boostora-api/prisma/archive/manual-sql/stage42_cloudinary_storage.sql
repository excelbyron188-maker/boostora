-- Stage 42 (additive only). For a database that already exists. A fresh database gets this from `prisma migrate dev`.
-- Rollback: DROP INDEX IF EXISTS "UploadedFile_deletedAt_idx"; ALTER TABLE "UploadedFile" DROP COLUMN "storage", DROP COLUMN "storageRef", DROP COLUMN "deletedAt";
ALTER TABLE "UploadedFile" ADD COLUMN IF NOT EXISTS "storage"    TEXT NOT NULL DEFAULT 'local';
ALTER TABLE "UploadedFile" ADD COLUMN IF NOT EXISTS "storageRef" TEXT;
ALTER TABLE "UploadedFile" ADD COLUMN IF NOT EXISTS "deletedAt"  TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "UploadedFile_deletedAt_idx" ON "UploadedFile"("deletedAt");
