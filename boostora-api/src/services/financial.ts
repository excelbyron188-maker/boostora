import { randomBytes } from "crypto";
import { Prisma, PrismaClient, TransactionStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { calculateFinancialPosition } from "../lib/financial-rules";
import { advertiserWithdrawableKobo, sumRecentDepositKobo } from "../lib/account-rules";
import { getSetting } from "./settings";

type Db = PrismaClient | Prisma.TransactionClient;

export type FinancialPosition = {
  ledgerBalanceKobo: number;
  reservedKobo: number;
  availableBalanceKobo: number;
};

export const ACTIVE_WITHDRAWAL_STATUSES = ["PENDING", "APPROVED", "PROCESSING"] as const;

/**
 * Ledger balance in integer kobo: completed credits minus completed debits.
 * Active withdrawals are reserved so the same funds cannot be requested twice.
 * Pass a transaction client when calling inside a transaction.
 */
export async function getFinancialPosition(userId: string, db?: Db): Promise<FinancialPosition> {
  // Outside a caller-owned transaction, read the ledger and reservations from one consistent DB snapshot.
  if (!db) {
    return prisma.$transaction(
      tx => getFinancialPosition(userId, tx),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  const [ledgerRows, reserved] = await Promise.all([
    db.$queryRaw<Array<{ ledgerBalanceKobo: bigint }>>`
      SELECT COALESCE(SUM(
        CASE
          WHEN type IN ('TASK_REWARD', 'REFERRAL_REWARD', 'DEPOSIT', 'REFUND', 'ADJUSTMENT')
            THEN "amountKobo"
          ELSE -"amountKobo"
        END
      ), 0)::bigint AS "ledgerBalanceKobo"
      FROM "WalletTransaction"
      WHERE "userId" = ${userId} AND status = 'COMPLETED'
    `,
    db.withdrawal.aggregate({ where: { userId, status: { in: [...ACTIVE_WITHDRAWAL_STATUSES] } }, _sum: { amountKobo: true, feeKobo: true } }),
  ]);
  const ledger = ledgerRows[0]?.ledgerBalanceKobo ?? 0n;
  const reservedAmount = reserved._sum.amountKobo || 0;
  const reservedFee = reserved._sum.feeKobo || 0;
  if (!Number.isSafeInteger(reservedAmount) || !Number.isSafeInteger(reservedFee) || !Number.isSafeInteger(reservedAmount + reservedFee)) throw new Error("Wallet reservation exceeds safe integer precision.");
  const available = ledger - BigInt(reservedAmount) - BigInt(reservedFee);
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  if (ledger > max || ledger < -max || available > max || available < -max) throw new Error("Wallet balance exceeds safe integer precision.");
  // Keep the pure implementation as the reference calculation for parity tests.
  const result = { ledgerBalanceKobo: Number(ledger), reservedKobo: reservedAmount + reservedFee, availableBalanceKobo: Number(available) };
  if (process.env.NODE_ENV === "test") {
    const reference = await db.walletTransaction.findMany({ where: { userId, status: TransactionStatus.COMPLETED }, select: { type: true, amountKobo: true } });
    const expected = calculateFinancialPosition(reference, reservedAmount, reservedFee);
    if (JSON.stringify(result) !== JSON.stringify(expected)) throw new Error("SQL financial position does not match the reference ledger calculation.");
  }
  return result;
}

/** Advertiser deposit hold: all completed deposits inside the configured window remain held, even if the advertiser has spent other wallet funds. */
export async function getAdvertiserWithdrawalHold(userId: string, db: Db = prisma, knownPosition?: Awaited<ReturnType<typeof getFinancialPosition>>) {
  const position = knownPosition ?? await getFinancialPosition(userId, db);
  const days = getSetting("ADVERTISER_DEPOSIT_HOLD_DAYS");
  const since = new Date(Date.now() - days * 86_400_000);
  const deposits = await db.walletTransaction.findMany({
    where: { userId, type: "DEPOSIT", status: "COMPLETED", createdAt: { gte: since } },
    select: { amountKobo: true, createdAt: true }, orderBy: { createdAt: "asc" },
  });
  const recentDepositKobo = sumRecentDepositKobo(deposits, new Date(), days);
  const result = advertiserWithdrawableKobo(position.availableBalanceKobo, recentDepositKobo);
  const availableOn = deposits.length ? new Date(Math.min(...deposits.map(d => d.createdAt.getTime() + days * 86_400_000))) : null;
  return { ...result, availableBalanceKobo: position.availableBalanceKobo, recentDepositKobo, availableOn };
}

export async function getAdvertiserWithdrawableKobo(
  userId: string, db?: Db, knownPosition?: Awaited<ReturnType<typeof getFinancialPosition>>,
  knownHold?: Awaited<ReturnType<typeof getAdvertiserWithdrawalHold>>,
): Promise<number> {
  const hold = knownHold ?? await getAdvertiserWithdrawalHold(userId, db ?? prisma, knownPosition);
  return hold.withdrawableKobo;
}

/** Takes a row lock on the user so concurrent money operations for one user run one after another. Call inside a transaction. */
export async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

export function makeReference(prefix: string) {
  return `${prefix}_${Date.now()}_${randomBytes(6).toString("hex").toUpperCase()}`;
}
