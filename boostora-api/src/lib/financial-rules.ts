/** Monetary values are integer kobo and must fit the Prisma Int column with fee headroom. */
export const MAX_KOBO_AMOUNT = 2_000_000_000;
export const CREDIT_TRANSACTION_TYPES = new Set([
  "TASK_REWARD",
  "REFERRAL_REWARD",
  "DEPOSIT",
  "REFUND",
  "ADJUSTMENT",
]);

export type CompletedLedgerEntry = { type: string; amountKobo: number };

/**
 * Computes spendable wallet funds using integer arithmetic only.
 * The caller supplies completed ledger rows and active withdrawal reservations.
 * Throws rather than rounding if the result cannot be represented safely in JS.
 */
export function calculateFinancialPosition(
  transactions: CompletedLedgerEntry[],
  reservedAmountKobo: number,
  reservedFeeKobo: number,
) {
  if (!Number.isSafeInteger(reservedAmountKobo) || reservedAmountKobo < 0 || !Number.isSafeInteger(reservedFeeKobo) || reservedFeeKobo < 0) {
    throw new Error("Invalid withdrawal reservation amount.");
  }

  let ledger = 0n;
  for (const tx of transactions) {
    if (!Number.isSafeInteger(tx.amountKobo) || tx.amountKobo < 0) {
      throw new Error("Invalid ledger amount.");
    }
    const amount = BigInt(tx.amountKobo);
    ledger += CREDIT_TRANSACTION_TYPES.has(tx.type) ? amount : -amount;
  }

  const reserved = BigInt(reservedAmountKobo) + BigInt(reservedFeeKobo);
  const available = ledger - reserved;
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  const min = -max;
  if (ledger > max || ledger < min || reserved > max || available > max || available < min) {
    throw new Error("Wallet balance exceeds safe integer precision.");
  }

  return {
    ledgerBalanceKobo: Number(ledger),
    reservedKobo: Number(reserved),
    availableBalanceKobo: Number(available),
  };
}

export function isValidKoboAmount(amountKobo: number): boolean {
  return Number.isSafeInteger(amountKobo) && amountKobo > 0 && amountKobo <= MAX_KOBO_AMOUNT;
}
