import { Router } from "express";
import { z } from "zod";
import { AccountStatus, AccountType, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { notify } from "../services/notifications";
import { getFinancialPosition, lockUser } from "../services/financial";
import { userRiskProfile } from "../services/fraud";
import { envDefault, isOverridden, getSetting, loadSettings, SettingKey } from "../services/settings";
import { accountStatusChange, SETTING_DEFS, STATUS_ACTIONS, statusChangeMessage, validateSetting } from "../lib/account-rules";
import { PROOF_TYPES } from "../lib/task-rules";
import { normalizeEngagementType } from "../lib/pure";
import { pricingMarginKobo } from "../lib/account-rules";
import { env } from "../config/env";
import { integrationStatus } from "../integrations/registry";

/**
 * Stage 15: the rest of the admin system. Mounted at /api/admin. Admin accounts only, checked on the server for every request.
 * User management, task management, platform settings, transaction records and analytics.
 * (Earlier stages already provide submissions review, campaigns/advertisers, withdrawals, deposits, FAQs, announcements,
 *  referral commissions, pricing rules, support and audit logs; see STAGE_15_SCOPE.md for where each lives.)
 */
export const adminSystemRouter = Router();
adminSystemRouter.use(authenticate, requireRole(AccountType.ADMIN));

const fail = (message: string, statusCode: number, errorCode?: string) => Object.assign(new Error(message), { statusCode, errorCode });
const id = z.string().min(1).max(40);
const page = z.coerce.number().int().min(1).max(100000).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(25);
const bool = z.enum(["true", "false"]).transform(v => v === "true");
const platformEnum = z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"]);
const DAY = 86_400_000;
const pages = (total: number, l: number) => Math.ceil(total / l);

// ------------------------------------------------------------------ users
const SAFE_USER = { id: true, firstName: true, lastName: true, username: true, email: true, accountType: true, status: true, emailVerifiedAt: true, referralCode: true, createdAt: true } as const; // never passwordHash

const userListSchema = z.object({
  accountType: z.nativeEnum(AccountType).optional(), status: z.nativeEnum(AccountStatus).optional(),
  verified: bool.optional(), q: z.string().trim().min(1).max(100).optional(),
  createdFrom: z.coerce.date().optional(), createdTo: z.coerce.date().optional(),
  sort: z.enum(["newest", "oldest", "name"]).default("newest"), page, limit,
});
adminSystemRouter.get("/users", async (req, res) => {
  const f = userListSchema.parse(req.query);
  const where: Prisma.UserWhereInput = {
    ...(f.accountType ? { accountType: f.accountType } : {}), ...(f.status ? { status: f.status } : {}),
    ...(f.verified === true ? { emailVerifiedAt: { not: null } } : f.verified === false ? { emailVerifiedAt: null } : {}),
    ...(f.createdFrom || f.createdTo ? { createdAt: { ...(f.createdFrom ? { gte: f.createdFrom } : {}), ...(f.createdTo ? { lte: f.createdTo } : {}) } } : {}),
    ...(f.q ? { OR: [{ username: { contains: f.q, mode: "insensitive" } }, { email: { contains: f.q, mode: "insensitive" } }, { firstName: { contains: f.q, mode: "insensitive" } }, { lastName: { contains: f.q, mode: "insensitive" } }, { referralCode: { equals: f.q.toUpperCase() } }] } : {}),
  };
  const orderBy: Prisma.UserOrderByWithRelationInput[] = f.sort === "name" ? [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }] : [{ createdAt: f.sort === "newest" ? "desc" : "asc" }, { id: "asc" }];
  const [items, total] = await Promise.all([prisma.user.findMany({ where, orderBy, skip: (f.page - 1) * f.limit, take: f.limit, select: SAFE_USER }), prisma.user.count({ where })]);
  return success(res, { items, page: f.page, limit: f.limit, total, pages: pages(total, f.limit) });
});

adminSystemRouter.get("/users/:id", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: { ...SAFE_USER, referredBy: { select: { id: true, username: true } }, _count: { select: { referrals: true } } } });
  if (!user) return failure(res, "User not found.", 404, "USER_NOT_FOUND");
  const uid = user.id, isEarner = user.accountType === "EARNER", isAdv = user.accountType === "ADVERTISER";
  const [wallet, withdrawals, tickets, social, statusHistory, logins, activity, submissions, campaigns, risk] = await Promise.all([
    user.accountType === "ADMIN" ? null : getFinancialPosition(uid),
    prisma.withdrawal.groupBy({ by: ["status"], where: { userId: uid }, _count: { _all: true }, _sum: { amountKobo: true } }),
    prisma.supportTicket.count({ where: { userId: uid, status: { in: ["OPEN", "IN_PROGRESS", "AWAITING_USER"] } } }),
    isEarner ? prisma.socialAccount.findMany({ where: { userId: uid }, select: { id: true, platform: true, username: true, status: true } }) : [],
    prisma.accountStatusChange.findMany({ where: { userId: uid }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.auditLog.findMany({ where: { actorId: uid, action: "AUTH_LOGIN" }, orderBy: { createdAt: "desc" }, take: 10, select: { createdAt: true, ipAddress: true, userAgent: true } }),
    prisma.auditLog.findMany({ where: { entityType: "User", entityId: uid }, orderBy: { createdAt: "desc" }, take: 20, select: { action: true, actorId: true, createdAt: true, details: true } }),
    isEarner ? prisma.taskSubmission.groupBy({ by: ["status"], where: { userId: uid }, _count: { _all: true } }) : [],
    isAdv ? prisma.campaign.groupBy({ by: ["status"], where: { advertiserId: uid }, _count: { _all: true }, _sum: { spentKobo: true } }) : [],
    isEarner ? userRiskProfile(uid) : null,
  ]);
  return success(res, {
    user: { ...user, referralsMade: user._count.referrals, _count: undefined },
    wallet, withdrawals: withdrawals.map(w => ({ status: w.status, count: w._count._all, totalKobo: w._sum.amountKobo ?? 0 })), openSupportTickets: tickets,
    socialAccounts: social, submissions: Object.fromEntries(submissions.map(s => [s.status, s._count._all])),
    campaigns: campaigns.map(c => ({ status: c.status, count: c._count._all, spentKobo: c._sum.spentKobo ?? 0 })),
    risk, statusHistory, recentLogins: logins, recentAdminActivity: activity,
  });
});

const statusSchema = z.object({ action: z.enum(STATUS_ACTIONS), reason: z.string().trim().max(1000).optional() });
adminSystemRouter.post("/users/:id/status", async (req, res) => {
  const body = statusSchema.parse(req.body);
  const adminId = req.authUser!.id;
  const out = await prisma.$transaction(async tx => {
    await lockUser(tx, req.params.id);
    const user = await tx.user.findUnique({ where: { id: req.params.id }, select: { id: true, accountType: true, status: true, emailVerifiedAt: true } });
    if (!user) throw fail("User not found.", 404, "USER_NOT_FOUND");
    const t = accountStatusChange({ actorId: adminId, targetId: user.id, targetType: user.accountType, status: user.status, action: body.action, reason: body.reason });
    if (!t.ok) throw fail(t.error, 409, "INVALID_ACCOUNT_STATE");
    const claimed = await tx.user.updateMany({ where: { id: user.id, status: t.from }, data: { status: t.to, ...((body.action === "ACTIVATE" || body.action === "REINSTATE") && !user.emailVerifiedAt ? { emailVerifiedAt: new Date() } : {}) } }); // only if nobody changed it meanwhile
    if (claimed.count !== 1) throw fail("This account changed while you were working. Reload and try again.", 409, "INVALID_ACCOUNT_STATE");
    await tx.accountStatusChange.create({ data: { userId: user.id, action: body.action, fromStatus: t.from, toStatus: t.to, reason: body.reason?.trim() || null, actorId: adminId } });
    await notify(tx, { userId: user.id, category: "SECURITY", ...statusChangeMessage(body.action) });
    const cancelledWithdrawals: Array<{ id: string; reference: string; amountKobo: number }> = [];
    if (["SUSPENDED", "BANNED", "DEACTIVATED"].includes(t.to)) {
      const cancellable = await tx.withdrawal.findMany({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] } }, select: { id: true, reference: true, amountKobo: true } });
      for (const withdrawal of cancellable) {
        const changed = await tx.withdrawal.updateMany({ where: { id: withdrawal.id, status: { in: ["PENDING", "APPROVED"] } }, data: { status: "REJECTED", payoutState: "REJECTED", adminNote: `Account ${body.action.toLowerCase()}: withdrawal cancelled`, reviewedById: adminId, reviewedAt: new Date() } });
        if (changed.count === 1) {
          cancelledWithdrawals.push(withdrawal);
          await notify(tx, { userId: user.id, category: "WITHDRAWAL", title: "Withdrawal cancelled", message: `Your withdrawal ${withdrawal.reference} was cancelled because your account was ${body.action.toLowerCase()}. The reserved amount has been released.` });
        }
      }
    }
    const [pendingWithdrawals, pendingSubmissions, activeCampaigns] = await Promise.all([
      tx.withdrawal.count({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED", "PROCESSING"] } } }),
      tx.taskSubmission.count({ where: { userId: user.id, status: "PENDING" } }),
      tx.campaign.count({ where: { advertiserId: user.id, status: { in: ["PENDING_APPROVAL", "ACTIVE", "PAUSED"] } } }),
    ]);
    const processingWithdrawals = await tx.withdrawal.findMany({ where: { userId: user.id, status: "PROCESSING" }, select: { id: true, reference: true, amountKobo: true, payoutState: true } });
    if (processingWithdrawals.length) {
      const admins = await tx.user.findMany({ where: { accountType: "ADMIN", status: "ACTIVE" }, select: { id: true } });
      for (const admin of admins) await notify(tx, { userId: admin.id, category: "SECURITY", title: "Processing payout needs attention", message: `Account ${user.id} was ${body.action.toLowerCase()}. ${processingWithdrawals.length} withdrawal(s) are already processing and must be reconciled; they were not cancelled.` });
    }
    return { id: user.id, from: t.from, to: t.to, verifiedByAdmin: (body.action === "ACTIVATE" || body.action === "REINSTATE") && !user.emailVerifiedAt, cancelledWithdrawals, needsAttention: { pendingWithdrawals, pendingSubmissions, activeCampaigns, processingWithdrawals } };
  });
  if (["SUSPENDED", "BANNED", "DEACTIVATED"].includes(out.to)) {
    await prisma.authSession.updateMany({ where: { userId: out.id, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  await audit({ actorId: adminId, action: `USER_${body.action}`, entityType: "User", entityId: out.id, ipAddress: req.ip, details: { from: out.from, to: out.to, reason: body.reason, verifiedByAdmin: out.verifiedByAdmin } });
  return success(res, { ...out, note: "Pending and approved withdrawals were cancelled and their reservations released. Processing payouts remain in flight and require reconciliation." }, "Account updated.");
});

// ------------------------------------------------------------------ tasks
const taskListSchema = z.object({
  status: z.enum(["AVAILABLE", "PAUSED", "COMPLETED", "ARCHIVED"]).optional(), platform: platformEnum.optional(),
  source: z.enum(["manual", "campaign"]).optional(), q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(["newest", "oldest", "reward_desc"]).default("newest"), page, limit,
});
adminSystemRouter.get("/tasks", async (req, res) => {
  const f = taskListSchema.parse(req.query);
  const where: Prisma.TaskWhereInput = { ...(f.status ? { status: f.status } : {}), ...(f.platform ? { platform: f.platform } : {}), ...(f.source ? { campaignId: f.source === "campaign" ? { not: null } : null } : {}), ...(f.q ? { OR: [{ title: { contains: f.q, mode: "insensitive" } }, { instructions: { contains: f.q, mode: "insensitive" } }] } : {}) };
  const orderBy: Prisma.TaskOrderByWithRelationInput[] = f.sort === "reward_desc" ? [{ rewardKobo: "desc" }, { id: "asc" }] : [{ createdAt: f.sort === "oldest" ? "asc" : "desc" }, { id: "asc" }];
  const [items, total] = await Promise.all([
    prisma.task.findMany({ where, orderBy, skip: (f.page - 1) * f.limit, take: f.limit, select: { id: true, title: true, platform: true, engagementType: true, rewardKobo: true, requiredQuantity: true, takenCount: true, proofType: true, status: true, expiresAt: true, campaignId: true, createdAt: true, _count: { select: { submissions: { where: { status: "PENDING" } } } } } }),
    prisma.task.count({ where }),
  ]);
  return success(res, { items: items.map(({ _count, ...t }) => ({ ...t, spotsLeft: Math.max(0, t.requiredQuantity - t.takenCount), pendingSubmissions: _count.submissions, managedByCampaign: !!t.campaignId })), page: f.page, limit: f.limit, total, pages: pages(total, f.limit) });
});

adminSystemRouter.get("/tasks/:id", async (req, res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.id } });
  if (!task) return failure(res, "Task not found.", 404, "TASK_NOT_FOUND");
  const [byStatus, paid] = await Promise.all([
    prisma.taskSubmission.groupBy({ by: ["status"], where: { taskId: task.id }, _count: { _all: true } }),
    prisma.taskSubmission.aggregate({ where: { taskId: task.id, status: "APPROVED" }, _sum: { rewardKobo: true } }),
  ]);
  return success(res, { task: { ...task, spotsLeft: Math.max(0, task.requiredQuantity - task.takenCount), managedByCampaign: !!task.campaignId }, submissions: Object.fromEntries(byStatus.map(s => [s.status, s._count._all])), rewardsPaidKobo: paid._sum.rewardKobo ?? 0 });
});

const taskEditSchema = z.object({
  title: z.string().trim().min(4).max(120).optional(), instructions: z.string().trim().min(10).max(3000).optional(),
  engagementType: z.string().trim().min(2).max(60).transform(normalizeEngagementType).optional(),
  targetUrl: z.string().url().max(500).optional(),
  rewardKobo: z.number().int().min(1).max(100_000_000).optional(), requiredQuantity: z.number().int().min(1).max(100_000).optional(),
  proofType: z.enum(PROOF_TYPES).optional(), expiresAt: z.coerce.date().nullable().optional(),
}).refine(v => Object.keys(v).length > 0, { message: "Send at least one field to change." });
adminSystemRouter.patch("/tasks/:id", async (req, res) => {
  const body = taskEditSchema.parse(req.body);
  const out = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Task" WHERE id = ${req.params.id} FOR UPDATE`; // same lock the submit route takes, so spots cannot change under us
    const before = await tx.task.findUnique({ where: { id: req.params.id } });
    if (!before) throw fail("Task not found.", 404, "TASK_NOT_FOUND");
    if (before.campaignId) throw fail("This task belongs to an advertiser campaign. Its quantity, price and target come from the campaign.", 409, "TASK_MANAGED_BY_CAMPAIGN");
    if (body.requiredQuantity !== undefined && body.requiredQuantity < before.takenCount) throw fail(`${before.takenCount} spots are already taken or waiting for review, so the quantity cannot go below that.`, 409, "QUANTITY_BELOW_TAKEN");
    if (body.expiresAt && body.expiresAt.getTime() <= Date.now()) throw fail("Expiry must be in the future.", 422, "INVALID_EXPIRY");
    const after = await tx.task.update({ where: { id: before.id }, data: body });
    return { before, after };
  });
  const changed = Object.keys(body).filter(k => JSON.stringify((out.before as any)[k]) !== JSON.stringify((out.after as any)[k]));
  await audit({ actorId: req.authUser!.id, action: "ADMIN_TASK_EDITED", entityType: "Task", entityId: out.after.id, ipAddress: req.ip, details: Object.fromEntries(changed.map(k => [k, { from: (out.before as any)[k], to: (out.after as any)[k] }])) });
  return success(res, { task: out.after, note: "A new reward applies to submissions made from now on; submissions already waiting for review keep the reward they were made with." }, "Task updated.");
});

// ------------------------------------------------------------------ platform settings
const settingView = async () => {
  const rows = await prisma.platformSetting.findMany();
  const by = new Map(rows.map(r => [r.key, r]));
  return SETTING_DEFS.map(d => ({ ...d, value: getSetting(d.key as SettingKey), defaultValue: envDefault(d.key), isOverridden: isOverridden(d.key), updatedAt: by.get(d.key)?.updatedAt ?? null, updatedById: by.get(d.key)?.updatedById ?? null }));
};
adminSystemRouter.get("/settings", async (_req, res) => success(res, { settings: await settingView(), note: "Per-engagement prices and earner rewards for campaigns are set under /api/pricing/admin." }));

const settingsSchema = z.object({ values: z.record(z.string(), z.number().nullable()).refine(v => Object.keys(v).length > 0 && Object.keys(v).length <= SETTING_DEFS.length, "Send the settings to change."), reason: z.string().trim().max(500).optional() });
adminSystemRouter.patch("/settings", async (req, res) => {
  const body = settingsSchema.parse(req.body);
  for (const [k, v] of Object.entries(body.values)) {
    if (v === null) { if (!SETTING_DEFS.some(d => d.key === k)) return failure(res, `Unknown setting ${k}.`, 422, "INVALID_SETTING"); continue; } // null = back to the .env default
    const problem = validateSetting(k, v);
    if (problem) return failure(res, problem, 422, "INVALID_SETTING");
  }
  const nextEarnerBps = body.values.REFERRAL_EARNER_COMMISSION_BPS === undefined ? getSetting("REFERRAL_EARNER_COMMISSION_BPS") : body.values.REFERRAL_EARNER_COMMISSION_BPS ?? envDefault("REFERRAL_EARNER_COMMISSION_BPS");
  const nextAdvertiserBps = body.values.REFERRAL_ADVERTISER_COMMISSION_BPS === undefined ? getSetting("REFERRAL_ADVERTISER_COMMISSION_BPS") : body.values.REFERRAL_ADVERTISER_COMMISSION_BPS ?? envDefault("REFERRAL_ADVERTISER_COMMISSION_BPS");
  if (body.values.REFERRAL_EARNER_COMMISSION_BPS !== undefined || body.values.REFERRAL_ADVERTISER_COMMISSION_BPS !== undefined) {
    const rules = await prisma.pricingRule.findMany({ select: { id: true, unitPriceKobo: true, earnerRewardKobo: true } });
    const invalid = rules.filter(rule => pricingMarginKobo({ unitPriceKobo: rule.unitPriceKobo, earnerRewardKobo: rule.earnerRewardKobo, earnerCommissionBps: nextEarnerBps, advertiserCommissionBps: nextAdvertiserBps }) < 0);
    if (invalid.length) return failure(res, `These referral rates would make ${invalid.length} existing pricing rule(s) loss-making. Adjust prices or rewards first.`, 422, "REFERRAL_RATE_BREAKS_PRICING_MARGIN");
  }
  const changes: Record<string, { from: number; to: number | "default" }> = {};
  await prisma.$transaction(async tx => {
    for (const [k, v] of Object.entries(body.values)) {
      const old = getSetting(k as SettingKey);
      if (v === null) await tx.platformSetting.deleteMany({ where: { key: k } });
      else await tx.platformSetting.upsert({ where: { key: k }, create: { key: k, value: v, updatedById: req.authUser!.id }, update: { value: v, updatedById: req.authUser!.id } });
      changes[k] = { from: old, to: v === null ? "default" : v };
    }
  });
  await loadSettings();
  await audit({ actorId: req.authUser!.id, action: "PLATFORM_SETTINGS_UPDATED", entityType: "PlatformSetting", ipAddress: req.ip, details: { changes, reason: body.reason } });
  return success(res, { settings: await settingView(), note: "Changes apply to new activity. Existing withdrawals, campaigns and commissions keep the terms they were created with." }, "Settings saved.");
});

adminSystemRouter.get("/settings/history", async (req, res) => {
  const p = z.object({ page, limit }).parse(req.query);
  const where = { action: "PLATFORM_SETTINGS_UPDATED" };
  const [items, total] = await Promise.all([prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (p.page - 1) * p.limit, take: p.limit, select: { id: true, actorId: true, createdAt: true, details: true } }), prisma.auditLog.count({ where })]);
  return success(res, { items, page: p.page, limit: p.limit, total, pages: pages(total, p.limit) });
});

// ------------------------------------------------------------------ transaction records (deposits, rewards, debits, refunds, withdrawals)
const txSchema = z.object({
  type: z.enum(["TASK_REWARD", "REFERRAL_REWARD", "DEPOSIT", "CAMPAIGN_DEBIT", "WITHDRAWAL", "REFUND", "ADJUSTMENT"]).optional(),
  status: z.enum(["PENDING", "COMPLETED", "FAILED", "REVERSED"]).optional(), userId: id.optional(), reference: z.string().trim().min(2).max(100).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(), page, limit,
});
adminSystemRouter.get("/transactions", async (req, res) => {
  const f = txSchema.parse(req.query);
  const where: Prisma.WalletTransactionWhereInput = { ...(f.type ? { type: f.type } : {}), ...(f.status ? { status: f.status } : {}), ...(f.userId ? { userId: f.userId } : {}), ...(f.reference ? { reference: { contains: f.reference, mode: "insensitive" } } : {}), ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}) };
  const [items, total, sum] = await Promise.all([
    prisma.walletTransaction.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.limit, take: f.limit, select: { id: true, type: true, status: true, amountKobo: true, reference: true, description: true, relatedEntityId: true, createdAt: true, user: { select: { id: true, username: true, accountType: true } } } }),
    prisma.walletTransaction.count({ where }), prisma.walletTransaction.aggregate({ where, _sum: { amountKobo: true } }),
  ]);
  return success(res, { items, page: f.page, limit: f.limit, total, pages: pages(total, f.limit), totalAmountKobo: sum._sum.amountKobo ?? 0 });
});

// ------------------------------------------------------------------ analytics
const analyticsSchema = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });
adminSystemRouter.get("/analytics/overview", async (req, res) => {
  const { days } = analyticsSchema.parse(req.query);
  const since = new Date(Date.now() - days * DAY);
  const num = (n: bigint | number) => Number(n);
  const [usersByType, usersByStatus, newUsers, signupsByDay, subsByDay, approvedByPlatform, tasksByStatus, campaignsByStatus, campaignMoney, campaignTaskRewards, txByType, withdrawalsByStatus, queues] = await Promise.all([
    prisma.user.groupBy({ by: ["accountType"], _count: { _all: true } }),
    prisma.user.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.user.count({ where: { createdAt: { gte: since } } }),
    prisma.$queryRaw<{ day: Date; accountType: string; n: bigint }[]>`SELECT date_trunc('day', "createdAt") AS day, "accountType"::text AS "accountType", COUNT(*) AS n FROM "User" WHERE "createdAt" >= ${since} GROUP BY 1, 2 ORDER BY 1`,
    prisma.$queryRaw<{ day: Date; status: string; n: bigint }[]>`SELECT date_trunc('day', "createdAt") AS day, "status"::text AS status, COUNT(*) AS n FROM "TaskSubmission" WHERE "createdAt" >= ${since} GROUP BY 1, 2 ORDER BY 1`,
    prisma.$queryRaw<{ platform: string; n: bigint; kobo: bigint }[]>`SELECT t."platform"::text AS platform, COUNT(*) AS n, COALESCE(SUM(s."rewardKobo"), 0) AS kobo FROM "TaskSubmission" s JOIN "Task" t ON t.id = s."taskId" WHERE s."status" = 'APPROVED' AND s."reviewedAt" >= ${since} GROUP BY 1 ORDER BY n DESC`,
    prisma.task.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.campaign.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.campaign.aggregate({ _sum: { spentKobo: true, fundedKobo: true, refundedKobo: true, spentRefundedKobo: true } }),
    prisma.taskSubmission.aggregate({ where: { status: "APPROVED", task: { campaignId: { not: null } } }, _sum: { rewardKobo: true } }),
    prisma.walletTransaction.groupBy({ by: ["type"], where: { status: "COMPLETED", createdAt: { gte: since } }, _sum: { amountKobo: true }, _count: { _all: true } }),
    prisma.withdrawal.groupBy({ by: ["status"], where: { createdAt: { gte: since } }, _sum: { amountKobo: true }, _count: { _all: true } }),
    Promise.all([prisma.taskSubmission.count({ where: { status: "PENDING" } }), prisma.campaign.count({ where: { status: "PENDING_APPROVAL" } }), prisma.withdrawal.count({ where: { status: "PENDING" } }), prisma.refundRequest.count({ where: { status: "PENDING" } }), prisma.fraudFlag.count({ where: { status: "OPEN" } }), prisma.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }), prisma.socialAccount.count({ where: { status: "PENDING" } })]),
  ]);
  const spent = campaignMoney._sum.spentKobo ?? 0, paidToEarners = campaignTaskRewards._sum.rewardKobo ?? 0, spentRefunded = campaignMoney._sum.spentRefundedKobo ?? 0;
  return success(res, {
    periodDays: days, since, timezoneNote: "Daily buckets are in UTC.",
    users: { byType: Object.fromEntries(usersByType.map(g => [g.accountType, g._count._all])), byStatus: Object.fromEntries(usersByStatus.map(g => [g.status, g._count._all])), newInPeriod: newUsers, signupsByDay: signupsByDay.map(r => ({ day: r.day, accountType: r.accountType, count: num(r.n) })) },
    tasks: { byStatus: Object.fromEntries(tasksByStatus.map(g => [g.status, g._count._all])), submissionsByDay: subsByDay.map(r => ({ day: r.day, status: r.status, count: num(r.n) })), approvedByPlatform: approvedByPlatform.map(r => ({ platform: r.platform, approved: num(r.n), rewardsKobo: num(r.kobo) })) },
    campaigns: { byStatus: Object.fromEntries(campaignsByStatus.map(g => [g.status, g._count._all])) },
    money: {
      inPeriodByType: txByType.map(g => ({ type: g.type, count: g._count._all, totalKobo: g._sum.amountKobo ?? 0 })),
      withdrawalsInPeriod: withdrawalsByStatus.map(g => ({ status: g.status, count: g._count._all, totalKobo: g._sum.amountKobo ?? 0 })),
      allTime: { advertiserSpendKobo: spent, paidToEarnersForCampaignsKobo: paidToEarners, spentRefundedKobo: spentRefunded, platformRevenueKobo: spent - spentRefunded - paidToEarners,
        revenueNote: "Delivered advertiser spend, minus refunds of delivered work, minus rewards paid to earners for campaign tasks. Hand-made tasks and referral commissions are not included. This is an operating figure, not an accounting statement." },
    },
    queues: { pendingSubmissions: queues[0], pendingCampaigns: queues[1], pendingWithdrawals: queues[2], pendingRefundRequests: queues[3], openFraudFlags: queues[4], openSupportTickets: queues[5], pendingSocialAccounts: queues[6] },
  });
});

// ------------------------------------------------------------------ email delivery operations (Stage 5)
adminSystemRouter.get("/email-outbox", async (req, res) => {
  const pageNo = Math.max(1, Number(req.query.page) || 1), pageSize = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const status = typeof req.query.status === "string" ? req.query.status.toUpperCase() : undefined;
  const where = status ? { status } : {};
  const [items, total, grouped] = await Promise.all([
    prisma.emailOutbox.findMany({ where, orderBy: { createdAt: "desc" }, skip: (pageNo - 1) * pageSize, take: pageSize, select: { id: true, recipient: true, subject: true, category: true, status: true, attempts: true, maxAttempts: true, nextAttemptAt: true, providerMessageId: true, acceptedAt: true, lastError: true, deliveredAt: true, createdAt: true } }),
    prisma.emailOutbox.count({ where }),
    prisma.emailOutbox.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  return success(res, { items, page: pageNo, limit: pageSize, total, pages: Math.ceil(total / pageSize), counts: Object.fromEntries(grouped.map(g => [g.status, g._count._all])) });
});
adminSystemRouter.post("/email-outbox/:id/retry", async (req, res) => {
  const row = await prisma.emailOutbox.findUnique({ where: { id: req.params.id } });
  if (!row) return failure(res, "Email record not found.", 404, "EMAIL_NOT_FOUND");
  if (row.status !== "FAILED") return failure(res, "Only failed or pending email can be retried.", 409, "EMAIL_NOT_RETRYABLE");
  const updated = await prisma.emailOutbox.update({ where: { id: row.id }, data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date(), lockedAt: null, lastError: null } });
  await audit({ actorId: req.authUser!.id, action: "EMAIL_RETRY_REQUESTED", entityType: "EmailOutbox", entityId: row.id, ipAddress: req.ip });
  return success(res, { id: updated.id, status: updated.status }, "Email queued for retry.");
});

// ------------------------------------------------------------------ integrations status
// Read-only live configuration summary. Never return credentials, secrets, tokens or provider key material.
adminSystemRouter.get("/integrations", (_req, res) => {
  const config = integrationStatus();
  const email = config.emailProvider === "resend"
    ? config.resendConfigured
      ? { state: "live", note: "Resend is configured. Delivery events are confirmed through the signed webhook when its secret is configured." }
      : { state: "missing_configuration", note: "Resend is selected, but its API key or verified sender address is missing." }
    : config.emailProvider === "console"
      ? { state: "development_only", note: "Console email is for local development and does not deliver messages to users." }
      : { state: "off", note: "Email delivery is disabled." };
  const paymentState = config.paymentProvider === "none"
    ? { state: "off", note: "PAYMENT_PROVIDER=none; online deposits are disabled." }
    : config.korapayMode === "live"
      ? config.korapayLiveEnabled
        ? { state: "live", note: "Korapay pay-ins are configured in live mode and live money movement is enabled." }
        : { state: "off", note: "Korapay is selected in live mode, but KORAPAY_LIVE_ENABLED=false keeps live pay-ins disabled." }
      : { state: "development_only", note: "Korapay pay-ins are configured in test mode; use sandbox credentials and test transactions." };
  const payoutState = config.payoutProvider === "none"
    ? { state: "off", note: "PAYOUT_PROVIDER=none; automatic bank payouts are disabled." }
    : config.korapayMode === "live"
      ? config.korapayLiveEnabled
        ? { state: "live", note: "Korapay payouts are configured in live mode and live money movement is enabled." }
        : { state: "off", note: "Korapay payouts are selected in live mode, but KORAPAY_LIVE_ENABLED=false prevents live transfers." }
      : { state: "development_only", note: "Korapay payouts are configured in test mode; use sandbox credentials and test transfers." };
  const storage = config.storageProvider === "cloudinary"
    ? config.cloudinaryConfigured
      ? { state: "live", note: "Private Cloudinary storage is configured for uploads." }
      : { state: "missing_configuration", note: "Cloudinary is selected, but one or more CLOUDINARY_* settings are missing." }
    : { state: "local", note: "Uploads are stored on this server's local disk. Use private Cloudinary storage for production." };
  return success(res, {
    items: [
      { key: "email", label: "Email delivery", ...email },
      { key: "payments", label: "Deposits", ...paymentState },
      { key: "payouts", label: "Bank payouts", ...payoutState },
      { key: "storage", label: "Proof and support file storage", ...storage },
      { key: "turnstile", label: "Turnstile abuse protection", state: config.turnstileConfigured ? "live" : "off", note: config.turnstileConfigured ? "Cloudflare Turnstile secret is configured on the API." : "TURNSTILE_SECRET_KEY is not configured." },
      { key: "admin-2fa", label: "Administrator two-factor authentication", state: config.admin2faRequired ? "live" : "off", note: config.admin2faRequired ? "ADMIN_2FA_REQUIRED is enabled." : "ADMIN_2FA_REQUIRED is disabled; this is not safe for production." },
    ],
    configuration: {
      paymentProvider: config.paymentProvider,
      payoutProvider: config.payoutProvider,
      korapayMode: config.korapayMode,
      korapayLiveEnabled: config.korapayLiveEnabled,
      korapayCredentialsConfigured: config.korapayKeyConfigured,
      storageProvider: config.storageProvider,
      emailProvider: config.emailProvider,
      resendConfigured: config.resendConfigured,
      resendWebhookConfigured: !!config.resendWebhookConfigured,
      cloudinaryConfigured: config.cloudinaryConfigured,
      turnstileConfigured: config.turnstileConfigured,
      admin2faRequired: config.admin2faRequired,
    },
    support: [
      { key: "email", label: "Support email", configured: !!env.SUPPORT_EMAIL.trim() },
      { key: "whatsapp", label: "WhatsApp", configured: !!env.SUPPORT_WHATSAPP.trim() },
      { key: "telegram", label: "Telegram", configured: !!env.SUPPORT_TELEGRAM.trim() },
      { key: "hours", label: "Support hours", configured: !!env.SUPPORT_HOURS.trim() },
    ],
  });
});
