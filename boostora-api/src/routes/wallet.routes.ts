import { Router } from "express";
import { AccountType, TransactionType } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate } from "../middleware/auth";
import { success } from "../lib/http";
import { getAdvertiserWithdrawableKobo, getAdvertiserWithdrawalHold, getFinancialPosition } from "../services/financial";
import { getSetting } from "../services/settings";

export const walletRouter = Router();

walletRouter.get("/summary", authenticate, async (req, res) => {
  const userId = req.authUser!.id;
  const isAdvertiser = req.authUser!.accountType === AccountType.ADVERTISER;
  const [position, pendingSubmissions, activeWithdrawals] = await Promise.all([
    getFinancialPosition(userId),
    prisma.taskSubmission.aggregate({ where: { userId, status: "PENDING" }, _sum: { rewardKobo: true }, _count: { id: true } }),
    prisma.withdrawal.aggregate({ where: { userId, status: { in: ["PENDING", "APPROVED", "PROCESSING"] } }, _sum: { amountKobo: true, feeKobo: true } }),
  ]);
  const advertiserHold = isAdvertiser
    ? await getAdvertiserWithdrawalHold(userId, undefined, position)
    : null;
  const advertiserWithdrawableKobo = advertiserHold
    ? await getAdvertiserWithdrawableKobo(userId, undefined, position, advertiserHold)
    : null;
  // availableBalanceKobo already excludes funds reserved by active withdrawals; pending task rewards are not spendable.
  return success(res, {
    currency: "NGN",
    ledgerBalanceKobo: position.ledgerBalanceKobo,
    reservedKobo: position.reservedKobo,
    availableBalanceKobo: position.availableBalanceKobo,
    ...(isAdvertiser ? { withdrawableBalanceKobo: advertiserWithdrawableKobo, heldRecentDepositKobo: advertiserHold!.heldKobo, nextDepositHoldReleaseAt: advertiserHold!.availableOn } : {}),
    ...(isAdvertiser ? { withdrawalApprovalRequired: true } : {}),
    pendingTaskRewardKobo: pendingSubmissions._sum.rewardKobo || 0,
    pendingTaskCount: pendingSubmissions._count.id,
    pendingWithdrawalKobo: (activeWithdrawals._sum.amountKobo || 0) + (activeWithdrawals._sum.feeKobo || 0),
    minWithdrawalKobo: getSetting("MIN_WITHDRAWAL_KOBO"), // so the withdrawal screen can validate before sending
  });
});

walletRouter.get("/transactions", authenticate, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const type = typeof req.query.type === "string" && Object.values(TransactionType).includes(req.query.type as TransactionType) ? (req.query.type as TransactionType) : undefined; // optional filter, e.g. ?type=DEPOSIT
  const where = { userId: req.authUser!.id, ...(type ? { type } : {}) };
  const [items, total] = await Promise.all([
    prisma.walletTransaction.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: "desc" } }),
    prisma.walletTransaction.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

walletRouter.get("/referrals", authenticate, async (req, res) => {
  const userId = req.authUser!.id;
  const [me, users, rewards] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } }),
    prisma.user.findMany({ where: { referredById: userId }, select: { id: true, username: true, accountType: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
    prisma.walletTransaction.aggregate({ where: { userId, type: "REFERRAL_REWARD", status: "COMPLETED" }, _sum: { amountKobo: true } }),
  ]);
  return success(res, { referralCode: me?.referralCode, totalReferrals: users.length, referralEarningsKobo: rewards._sum.amountKobo || 0, referrals: users });
});
