ALTER TABLE "EmailOutbox" ADD COLUMN "provider" TEXT;
CREATE INDEX "EmailOutbox_provider_acceptedAt_idx" ON "EmailOutbox"("provider", "acceptedAt");
