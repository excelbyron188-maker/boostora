-- Add the missing Prisma relation from Withdrawal to BankAccount.
-- Fail clearly rather than creating a constraint over orphaned references.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Withdrawal" w
    LEFT JOIN "BankAccount" b ON b."id" = w."bankAccountId"
    WHERE b."id" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot add Withdrawal.bankAccount relation: one or more withdrawals reference a missing BankAccount.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Withdrawal_bankAccountId_fkey'
      AND conrelid = '"Withdrawal"'::regclass
  ) THEN
    ALTER TABLE "Withdrawal"
      ADD CONSTRAINT "Withdrawal_bankAccountId_fkey"
      FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
