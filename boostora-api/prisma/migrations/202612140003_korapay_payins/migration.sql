-- Stage 3: Korapay advertiser pay-ins. Additive; existing ledger rows are untouched.
CREATE TYPE "DepositIntentStatus" AS ENUM ('INITIALIZING', 'PENDING', 'COMPLETED', 'FAILED', 'EXPIRED');
CREATE TABLE "DepositIntent" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "reference" TEXT NOT NULL, "idempotencyKey" TEXT, "provider" TEXT NOT NULL DEFAULT 'korapay',
 "providerReference" TEXT, "expectedAmountKobo" INTEGER NOT NULL, "currency" TEXT NOT NULL DEFAULT 'NGN',
 "status" "DepositIntentStatus" NOT NULL DEFAULT 'INITIALIZING', "checkoutUrl" TEXT, "failureReason" TEXT,
 "verifiedAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "expiresAt" TIMESTAMP(3) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "DepositIntent_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "DepositIntent_idempotencyKey_key" ON "DepositIntent"("idempotencyKey");
CREATE UNIQUE INDEX "DepositIntent_reference_key" ON "DepositIntent"("reference");
CREATE UNIQUE INDEX "DepositIntent_providerReference_key" ON "DepositIntent"("providerReference");
CREATE INDEX "DepositIntent_userId_createdAt_idx" ON "DepositIntent"("userId", "createdAt");
CREATE INDEX "DepositIntent_status_expiresAt_idx" ON "DepositIntent"("status", "expiresAt");
ALTER TABLE "DepositIntent" ADD CONSTRAINT "DepositIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "ProviderEvent" (
 "id" TEXT NOT NULL, "provider" TEXT NOT NULL, "providerEventId" TEXT NOT NULL, "eventType" TEXT NOT NULL,
 "reference" TEXT, "signatureValid" BOOLEAN NOT NULL, "payloadHash" TEXT NOT NULL, "processingStatus" TEXT NOT NULL DEFAULT 'RECEIVED',
 "processingError" TEXT, "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "processedAt" TIMESTAMP(3),
 CONSTRAINT "ProviderEvent_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "ProviderEvent_provider_providerEventId_key" ON "ProviderEvent"("provider", "providerEventId");
CREATE INDEX "ProviderEvent_provider_reference_idx" ON "ProviderEvent"("provider", "reference");
CREATE INDEX "ProviderEvent_processingStatus_receivedAt_idx" ON "ProviderEvent"("processingStatus", "receivedAt");
