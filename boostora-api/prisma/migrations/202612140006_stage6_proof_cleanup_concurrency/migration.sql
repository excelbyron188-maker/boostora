-- Stage 6: serialize proof attachment and deletion using a short database lease.
ALTER TABLE "UploadedFile" ADD COLUMN "deletingAt" TIMESTAMP(3);
CREATE INDEX "UploadedFile_deletingAt_idx" ON "UploadedFile"("deletingAt");
