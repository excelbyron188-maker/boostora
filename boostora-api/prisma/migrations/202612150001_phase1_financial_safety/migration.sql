-- Phase 1: support completed-ledger balance queries by user and status.
-- Additive index; safe to apply without changing existing wallet rows.
CREATE INDEX IF NOT EXISTS "WalletTransaction_userId_status_idx"
  ON "WalletTransaction"("userId", "status");

-- Track repeated provider 404s without treating a missing query result as proof of non-payment.
ALTER TABLE "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutNotFoundCount" INTEGER NOT NULL DEFAULT 0;

-- Hold paid charges with a provider-verified amount different from our expected order.
ALTER TYPE "DepositIntentStatus" ADD VALUE IF NOT EXISTS 'AMOUNT_MISMATCH';
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "verifiedAmountKobo" INTEGER;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "mismatchDirection" TEXT;
