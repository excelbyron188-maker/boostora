-- Phase 3: manual deposit dual control, referral spend rules and bank-name review.
ALTER TYPE "CommissionSource" ADD VALUE IF NOT EXISTS 'ADVERTISER_SPEND';

DO $$ BEGIN
  CREATE TYPE "ManualDepositRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "BankNameMatchStatus" AS ENUM ('MATCH', 'MISMATCH', 'ADMIN_OVERRIDE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "signupIp" TEXT;
ALTER TABLE "Referral" ADD COLUMN IF NOT EXISTS "flagged" BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE "BankAccount" ADD COLUMN IF NOT EXISTS "nameMatchStatus" "BankNameMatchStatus" NOT NULL DEFAULT 'MATCH';
ALTER TABLE "Withdrawal" ADD COLUMN IF NOT EXISTS "firstWithdrawalReview" BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE "Withdrawal" ADD COLUMN IF NOT EXISTS "approvedById" TEXT;
ALTER TABLE "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutInitiatedById" TEXT;

CREATE TABLE IF NOT EXISTS "ManualDepositRequest" (
  "id" TEXT NOT NULL,
  "advertiserId" TEXT NOT NULL,
  "amountKobo" INTEGER NOT NULL,
  "externalReference" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "status" "ManualDepositRequestStatus" NOT NULL DEFAULT 'PENDING',
  "requestedById" TEXT NOT NULL,
  "decidedById" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  "walletTransactionId" TEXT,
  CONSTRAINT "ManualDepositRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ManualDepositRequest_externalReference_key" ON "ManualDepositRequest"("externalReference");
CREATE UNIQUE INDEX IF NOT EXISTS "ManualDepositRequest_walletTransactionId_key" ON "ManualDepositRequest"("walletTransactionId");
CREATE INDEX IF NOT EXISTS "ManualDepositRequest_status_requestedAt_idx" ON "ManualDepositRequest"("status", "requestedAt");
CREATE INDEX IF NOT EXISTS "ManualDepositRequest_advertiserId_requestedAt_idx" ON "ManualDepositRequest"("advertiserId", "requestedAt");
DO $$ BEGIN ALTER TABLE "ManualDepositRequest" ADD CONSTRAINT "ManualDepositRequest_advertiserId_fkey" FOREIGN KEY ("advertiserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ManualDepositRequest" ADD CONSTRAINT "ManualDepositRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ManualDepositRequest" ADD CONSTRAINT "ManualDepositRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ManualDepositRequest" ADD CONSTRAINT "ManualDepositRequest_walletTransactionId_fkey" FOREIGN KEY ("walletTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Preserve the exact prior state so this data-policy change can be rolled back if needed.
CREATE TABLE IF NOT EXISTS "ReferralCommissionCancellationBackup" (
  "commissionId" TEXT NOT NULL,
  "previousStatus" "CommissionStatus" NOT NULL,
  "previousNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReferralCommissionCancellationBackup_pkey" PRIMARY KEY ("commissionId")
);
INSERT INTO "ReferralCommissionCancellationBackup" ("commissionId", "previousStatus", "previousNote")
SELECT "id", "status", "note" FROM "ReferralCommission"
WHERE "source" = 'ADVERTISER_DEPOSIT' AND "status" = 'PENDING'
ON CONFLICT ("commissionId") DO NOTHING;

-- Pending commissions that were earned on deposits are no longer valid under the spend-based policy.
UPDATE "ReferralCommission"
SET "status" = 'CANCELLED',
    "note" = concat_ws(' | ', NULLIF("note", ''), 'Cancelled: advertiser referral commissions are now earned on approved delivered spend, not deposits.')
WHERE "source" = 'ADVERTISER_DEPOSIT' AND "status" = 'PENDING';
