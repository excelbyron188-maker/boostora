import { Router } from "express";
import { z } from "zod";
import { AccountType, CommissionStatus, TransactionStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { normalizeReferralCode } from "../lib/pure";
import { rateLimit } from "../lib/rate-limit";
import { notify } from "../services/notifications";
import { lockUser } from "../services/financial";
import { requireAdminPassword } from "../middleware/admin-step-up";

const validateLimiter = rateLimit({ name: "referral-validate", max: 30, windowMs: 10 * 60 * 1000 });

export const referralsRouter = Router();

function paging(query: Record<string, unknown>, maxLimit = 50) {
  const rawPage = Number(query.page);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? Math.min(rawPage, 1_000_000) : 1;
  const rawLimit = Number(query.limit);
  const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0 ? Math.min(maxLimit, rawLimit) : Math.min(maxLimit, 20);
  return { page, limit, skip: (page - 1) * limit };
}

// Public: lets the sign-up screen check a code before submitting. Reveals only a first name.
referralsRouter.get("/validate/:code", validateLimiter, async (req, res) => {
  const code = normalizeReferralCode(req.params.code);
  const referrer = code
    ? await prisma.user.findUnique({ where: { referralCode: code }, select: { firstName: true, status: true, accountType: true } })
    : null;
  if (!referrer || referrer.status !== "ACTIVE" || referrer.accountType === AccountType.ADMIN) return success(res, { valid: false });
  return success(res, { valid: true, referrerFirstName: referrer.firstName });
});

// Own referral dashboard: code, link and statistics. Works for Earners and Advertisers.
referralsRouter.get("/me", authenticate, requireRole(AccountType.EARNER, AccountType.ADVERTISER), async (req, res) => {
  const userId = req.authUser!.id;
  const [user, byType, activeCount, commissionGroups] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } }),
    prisma.user.groupBy({ by: ["accountType"], where: { referredById: userId }, _count: { id: true } }),
    prisma.user.count({ where: { referredById: userId, status: "ACTIVE" } }),
    prisma.referralCommission.groupBy({ by: ["status"], where: { referrerId: userId }, _sum: { amountKobo: true }, _count: { id: true } }),
  ]);
  const count = (t: string) => byType.find(b => b.accountType === t)?._count.id ?? 0;
  const commission = (s: string) => {
    const g = commissionGroups.find(c => c.status === s);
    return { count: g?._count.id ?? 0, totalKobo: g?._sum.amountKobo ?? 0 };
  };
  return success(res, {
    referralCode: user?.referralCode,
    referralLink: new URL(`/register?ref=${encodeURIComponent(user?.referralCode ?? "")}`, env.FRONTEND_ORIGIN).toString(),
    totalReferrals: count("EARNER") + count("ADVERTISER"),
    earnerReferrals: count("EARNER"),
    advertiserReferrals: count("ADVERTISER"),
    activeReferrals: activeCount,
    commissions: { pending: commission("PENDING"), paid: commission("PAID"), cancelled: commission("CANCELLED") },
  });
});

referralsRouter.get("/me/history", authenticate, requireRole(AccountType.EARNER, AccountType.ADVERTISER), async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const where = { referrerId: req.authUser!.id };
  const [items, total] = await Promise.all([
    prisma.referral.findMany({
      where, skip, take: limit, orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, referredUser: { select: { username: true, accountType: true, status: true } } },
    }),
    prisma.referral.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

referralsRouter.get("/me/commissions", authenticate, requireRole(AccountType.EARNER, AccountType.ADVERTISER), async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const status = req.query.status === undefined ? null : z.nativeEnum(CommissionStatus).safeParse(req.query.status);
  if (status && !status.success) return failure(res, "Invalid commission status.", 400, "INVALID_STATUS");
  const where = { referrerId: req.authUser!.id, ...(status?.success ? { status: status.data } : {}) };
  const [items, total] = await Promise.all([
    prisma.referralCommission.findMany({
      where, skip, take: limit, orderBy: { createdAt: "desc" },
      select: {
        id: true, source: true, baseAmountKobo: true, rateBps: true, amountKobo: true, status: true, paidAt: true, createdAt: true,
        referral: { select: { referredUser: { select: { username: true, accountType: true } } } },
      },
    }),
    prisma.referralCommission.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

// ---- Admin ----
referralsRouter.get("/admin/commissions", authenticate, requireRole(AccountType.ADMIN), async (req, res) => {
  const { page, limit, skip } = paging(req.query, 100);
  const status = z.nativeEnum(CommissionStatus).safeParse(req.query.status ?? "PENDING");
  if (!status.success) return failure(res, "Invalid commission status.", 400, "INVALID_STATUS");
  const where = { status: status.data };
  const [items, total] = await Promise.all([
    prisma.referralCommission.findMany({
      where, skip, take: limit, orderBy: { createdAt: "asc" },
      include: { referrer: { select: { id: true, username: true, accountType: true, status: true } }, referral: { select: { flagged: true, referredUser: { select: { id: true, username: true, accountType: true } } } } },
    }),
    prisma.referralCommission.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

referralsRouter.patch("/admin/commissions/:id", authenticate, requireRole(AccountType.ADMIN), requireAdminPassword, async (req, res) => {
  const body = z.object({ action: z.enum(["PAY", "CANCEL"]), note: z.string().trim().max(500).optional() }).parse(req.body);
  const commission = await prisma.referralCommission.findUnique({ where: { id: req.params.id }, include: { referrer: { select: { status: true } } } });
  if (!commission) return failure(res, "Commission not found.", 404, "COMMISSION_NOT_FOUND");
  if (commission.status !== "PENDING") return failure(res, `This commission is already ${commission.status.toLowerCase()}.`, 409, "COMMISSION_NOT_PENDING");
  const referralInfo = await prisma.referral.findUnique({ where: { id: commission.referralId }, select: { flagged: true } });
  if (body.action === "PAY" && referralInfo?.flagged && !(body.note && body.note.trim().length >= 10)) return failure(res, "A review note of at least 10 characters is required before paying a same-IP flagged commission.", 422, "FLAGGED_COMMISSION_NOTE_REQUIRED");
  if (body.action === "PAY" && commission.referrer.status !== "ACTIVE") return failure(res, "The referrer's account is not active, so the commission cannot be paid.", 409, "REFERRER_NOT_ACTIVE");

  const result = await prisma.$transaction(async tx => {
    // Serialize commission settlement with account status changes and other wallet operations.
    await lockUser(tx, commission.referrerId);
    const currentReferrer = await tx.user.findUnique({ where: { id: commission.referrerId }, select: { status: true } });
    if (!currentReferrer) throw Object.assign(new Error("The referrer no longer exists."), { statusCode: 409 });
    if (body.action === "PAY" && currentReferrer.status !== "ACTIVE") {
      throw Object.assign(new Error("The referrer's account is not active, so the commission cannot be paid."), { statusCode: 409 });
    }
    // Guarded update: only one caller can move PENDING -> PAID/CANCELLED, so a double click or retry cannot pay twice.
    const claimed = await tx.referralCommission.updateMany({
      where: { id: commission.id, status: "PENDING" },
      data: { status: body.action === "PAY" ? "PAID" : "CANCELLED", reviewedById: req.authUser!.id, note: body.note, ...(body.action === "PAY" ? { paidAt: new Date() } : {}) },
    });
    if (claimed.count !== 1) throw Object.assign(new Error("This commission was already processed."), { statusCode: 409 });

    if (body.action === "PAY") {
      const ledger = await tx.walletTransaction.create({
        data: {
          userId: commission.referrerId, type: "REFERRAL_REWARD", status: TransactionStatus.COMPLETED,
          amountKobo: commission.amountKobo, reference: `REFCOM-${commission.id}`,
          description: "Referral commission", relatedEntityId: commission.id,
        },
      });
      await tx.referralCommission.update({ where: { id: commission.id }, data: { walletTransactionId: ledger.id } });
    }
    await notify(tx, {
      userId: commission.referrerId, category: "REFERRAL",
      title: body.action === "PAY" ? "Referral commission paid" : "Referral commission cancelled",
      message: body.action === "PAY"
        ? `₦${(commission.amountKobo / 100).toLocaleString("en-NG")} referral commission was added to your wallet.`
        : `A referral commission was cancelled.${body.note ? ` Note: ${body.note}` : ""}`,
    });
    return tx.referralCommission.findUnique({ where: { id: commission.id } });
  });

  await audit({ actorId: req.authUser!.id, action: `REFERRAL_COMMISSION_${body.action}`, entityType: "ReferralCommission", entityId: commission.id, ipAddress: req.ip, details: { amountKobo: commission.amountKobo } });
  return success(res, result, body.action === "PAY" ? "Commission paid." : "Commission cancelled.");
});
