import { Router } from "express";
import { AccountType } from "@prisma/client";
import { authenticate, requireRole } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { success } from "../lib/http";
import { z } from "zod";

export const adminRouter = Router();
adminRouter.use(authenticate, requireRole(AccountType.ADMIN));

// Admin-only deployment diagnostic. Compare req.ip with the raw forwarded chain after each proxy/DNS change.
adminRouter.get("/diagnostics/client-ip", (req, res) => success(res, {
  clientIp: req.ip ?? null,
  forwardedFor: req.get("x-forwarded-for") ?? null,
  trustedProxyHops: req.app.get("trust proxy"),
  ips: req.ips,
}));

adminRouter.get("/overview", async (_req, res) => {
  const [users, earners, advertisers, pendingSubmissions, pendingCampaigns, pendingWithdrawals, pendingRefundRequests, openFraudFlags, flaggedPendingSubmissions, restrictedEarners] = await Promise.all([
    prisma.user.count(), prisma.user.count({ where: { accountType: "EARNER" } }),
    prisma.user.count({ where: { accountType: "ADVERTISER" } }),
    prisma.taskSubmission.count({ where: { status: "PENDING" } }),
    prisma.campaign.count({ where: { status: "PENDING_APPROVAL" } }),
    prisma.withdrawal.count({ where: { status: "PENDING" } }),
    prisma.refundRequest.count({ where: { status: "PENDING" } }),
    prisma.fraudFlag.count({ where: { status: "OPEN" } }),
    prisma.taskSubmission.count({ where: { status: "PENDING", riskScore: { gt: 0 } } }),
    prisma.user.count({ where: { status: "RESTRICTED" } }),
  ]);
  return success(res, { users, earners, advertisers, pendingSubmissions, pendingCampaigns, pendingWithdrawals, pendingRefundRequests, openFraudFlags, flaggedPendingSubmissions, restrictedEarners });
});

const auditSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  action: z.string().max(80).optional(), entityType: z.string().max(60).optional(), entityId: z.string().max(60).optional(), actorId: z.string().max(60).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
});
adminRouter.get("/audit-logs", async (req, res) => {
  const f = auditSchema.parse(req.query);
  const where = {
    ...(f.action ? { action: f.action } : {}), ...(f.entityType ? { entityType: f.entityType } : {}), ...(f.entityId ? { entityId: f.entityId } : {}), ...(f.actorId ? { actorId: f.actorId } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.limit, take: f.limit }),
    prisma.auditLog.count({ where }),
  ]);
  return success(res, { items, page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});
