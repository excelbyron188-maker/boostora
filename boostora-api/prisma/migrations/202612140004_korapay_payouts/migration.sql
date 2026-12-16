-- Stage 4: Korapay disbursements, bank ownership resolution and advertiser withdrawals. Additive only.
ALTER TABLE "BankAccount" ADD COLUMN "verifiedAt" TIMESTAMP(3), ADD COLUMN "verificationProvider" TEXT;
ALTER TABLE "Withdrawal" ADD COLUMN "payoutProvider" TEXT, ADD COLUMN "providerReference" TEXT, ADD COLUMN "payoutState" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED', ADD COLUMN "payoutSubmittedAt" TIMESTAMP(3), ADD COLUMN "payoutVerifiedAt" TIMESTAMP(3), ADD COLUMN "payoutLastCheckedAt" TIMESTAMP(3), ADD COLUMN "payoutFailureReason" TEXT, ADD COLUMN "payoutAttemptCount" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "payoutProviderFeeKobo" INTEGER;
CREATE UNIQUE INDEX "Withdrawal_providerReference_key" ON "Withdrawal"("providerReference");
CREATE INDEX "Withdrawal_payoutState_updatedAt_idx" ON "Withdrawal"("payoutState", "updatedAt");
-- Existing PROCESSING rows predate provider automation and may represent manual bank transfers.
-- Keep them out of the automatic Korapay reconciliation queue; admins close these legacy rows manually.
UPDATE "Withdrawal" SET "payoutState" = 'LEGACY_MANUAL' WHERE "status" = 'PROCESSING';
