import { Router } from "express";
import { getSetting } from "../services/settings";
import { z } from "zod";
import { AccountStatus, AccountType, CampaignStatus, Prisma, RefundRequestStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { notify } from "../services/notifications";
import { getFinancialPosition, lockUser } from "../services/financial";
import { refundUnspent as refundUnspentFor, resolveRefundRequest } from "../services/campaign-funds";
import { applyCampaignAction } from "../services/campaign-lifecycle";
import { campaignExpenditure, refundEligibility } from "../lib/campaign-rules";
import { normalizeEngagementType } from "../lib/pure";
import { env } from "../config/env";

/**
 * Stage 12 — admin side of campaigns: approval queue, review, approve/reject, order management,
 * budget monitoring, refund disputes and advertiser management.
 * Every route here requires a signed-in ADMIN; the check runs on the server for each request.
 */
export const adminCampaignsRouter = Router();
adminCampaignsRouter.use(authenticate, requireRole(AccountType.ADMIN));

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const platform = z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"]);
const pageOf = { page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(50).default(25) };
const advertiserBrief = { select: { id: true, username: true, email: true, firstName: true, lastName: true, status: true } } as const;
const withProgress = <T extends { quantity: number; completedCount: number }>(c: T) => ({ ...c, remainingQuantity: Math.max(0, c.quantity - c.completedCount), progressPercent: c.quantity ? Math.min(100, Math.floor((c.completedCount / c.quantity) * 100)) : 0 });

// ------------------------------------------------------------------ campaigns: queue and list
const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.string().optional().transform(v => v ? v.split(",").map(x => x.trim().toUpperCase()).filter(Boolean) : []).pipe(z.array(z.nativeEnum(CampaignStatus)).max(9)),
  platform: platform.optional(),
  engagementType: z.string().min(2).max(40).transform(normalizeEngagementType).optional(),
  advertiserId: z.string().max(40).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(["submittedAt", "createdAt", "budgetKobo", "quantity", "spentKobo"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  ...pageOf,
});

// The approval queue is this list with status=PENDING_APPROVAL (oldest first by default).
adminCampaignsRouter.get("/campaigns", async (req, res) => {
  const f = listSchema.parse(req.query);
  const queueOnly = f.status.length === 1 && f.status[0] === "PENDING_APPROVAL";
  const sort = req.query.sort === undefined && queueOnly ? "submittedAt" : f.sort;
  const order = req.query.order === undefined && queueOnly ? "asc" : f.order;
  const where: Prisma.CampaignWhereInput = {
    status: f.status.length ? { in: f.status } : { not: CampaignStatus.DRAFT }, // other people's unsubmitted drafts are not the admin's business
    ...(f.platform ? { platform: f.platform } : {}),
    ...(f.engagementType ? { engagementType: f.engagementType } : {}),
    ...(f.advertiserId ? { advertiserId: f.advertiserId } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    ...(f.q ? { OR: [
      { title: { contains: f.q, mode: "insensitive" } }, { targetUrl: { contains: f.q, mode: "insensitive" } }, { id: f.q },
      { advertiser: { OR: [{ username: { contains: f.q, mode: "insensitive" } }, { email: { contains: f.q, mode: "insensitive" } }] } },
    ] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.campaign.findMany({ where, skip: (f.page - 1) * f.limit, take: f.limit, orderBy: [{ [sort]: order } as Prisma.CampaignOrderByWithRelationInput, { id: "asc" }], include: { advertiser: advertiserBrief } }),
    prisma.campaign.count({ where }),
  ]);
  return success(res, { items: items.map(i => ({ ...withProgress(i), expenditure: campaignExpenditure(i) })), page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

// Budget monitoring across the whole platform.
adminCampaignsRouter.get("/campaigns/budget-summary", async (_req, res) => {
  const live: CampaignStatus[] = ["PENDING_APPROVAL", "APPROVED", "ACTIVE", "PAUSED"];
  const [byStatus, totals, held, margin, oldest, pendingRefunds] = await Promise.all([
    prisma.campaign.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.campaign.aggregate({ where: { status: { not: CampaignStatus.DRAFT } }, _sum: { fundedKobo: true, spentKobo: true, refundedKobo: true, spentRefundedKobo: true } }),
    prisma.campaign.aggregate({ where: { status: { in: live } }, _sum: { fundedKobo: true, spentKobo: true, refundedKobo: true } }),
    prisma.$queryRaw<{ margin: bigint }[]>`SELECT COALESCE(SUM("completedCount" * ("unitPriceKobo" - "earnerRewardKobo")), 0)::bigint AS margin FROM "Campaign" WHERE "status" <> 'DRAFT'`,
    prisma.campaign.findFirst({ where: { status: "PENDING_APPROVAL" }, orderBy: { submittedAt: "asc" }, select: { id: true, submittedAt: true } }),
    prisma.refundRequest.aggregate({ where: { status: "PENDING" }, _count: { _all: true }, _sum: { amountKobo: true } }),
  ]);
  const t = totals._sum, h = held._sum;
  const counts: Record<string, number> = {};
  for (const r of byStatus) counts[r.status] = r._count._all;
  return success(res, {
    campaignCounts: counts,
    advertiserFundsInCampaigns: { fundedKobo: t.fundedKobo ?? 0, spentKobo: t.spentKobo ?? 0, returnedKobo: (t.refundedKobo ?? 0) + (t.spentRefundedKobo ?? 0) },
    // Money still held for live campaigns that has not been spent or returned.
    heldForLiveCampaignsKobo: Math.max(0, (h.fundedKobo ?? 0) - (h.spentKobo ?? 0) - (h.refundedKobo ?? 0)),
    // Spend minus earner rewards on delivered engagements, before refunds of delivered work.
    grossMarginKobo: Number(margin[0]?.margin ?? 0),
    oldestPendingCampaign: oldest,
    pendingRefundRequests: { count: pendingRefunds._count._all, amountKobo: pendingRefunds._sum.amountKobo ?? 0 },
  });
});

// Everything an admin needs to review one campaign.
adminCampaignsRouter.get("/campaigns/:id", async (req, res) => {
  const c = await prisma.campaign.findUnique({ where: { id: req.params.id }, include: { advertiser: advertiserBrief, task: { select: { id: true, status: true, rewardKobo: true, requiredQuantity: true } } } });
  if (!c || c.status === "DRAFT") return failure(res, "Campaign not found.", 404, "CAMPAIGN_NOT_FOUND");
  const [position, events, refundRequests, rule, advertiserCampaigns, pendingSubs, pendingReq] = await Promise.all([
    getFinancialPosition(c.advertiserId),
    prisma.campaignEvent.findMany({ where: { campaignId: c.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 500 }),
    prisma.refundRequest.findMany({ where: { campaignId: c.id }, orderBy: { createdAt: "desc" } }),
    prisma.pricingRule.findUnique({ where: { platform_engagementType: { platform: c.platform, engagementType: c.engagementType } } }),
    prisma.campaign.groupBy({ by: ["status"], where: { advertiserId: c.advertiserId }, _count: { _all: true } }),
    prisma.taskSubmission.count({ where: { status: "PENDING", task: { campaignId: c.id } } }),
    refundEligibilityPending(c.id),
  ]);
  const { advertiser, task, ...campaign } = c;
  return success(res, {
    campaign: { ...withProgress(campaign), expenditure: campaignExpenditure(campaign) },
    advertiser, advertiserWalletAvailableKobo: position.availableBalanceKobo,
    advertiserCampaignCounts: Object.fromEntries(advertiserCampaigns.map(r => [r.status, r._count._all])),
    task, submissionsAwaitingReview: pendingSubs,
    // Shows whether admin changed the price after this campaign was created (the campaign keeps its own price).
    pricing: { campaignUnitPriceKobo: c.unitPriceKobo, campaignEarnerRewardKobo: c.earnerRewardKobo, currentRule: rule ? { unitPriceKobo: rule.unitPriceKobo, earnerRewardKobo: rule.earnerRewardKobo, isActive: rule.isActive } : null },
    refund: { ...refundEligibility(campaign, new Date(), getSetting("REFUND_WINDOW_DAYS"), pendingReq) },
    refundRequests, events,
  });
});
async function refundEligibilityPending(campaignId: string) { return !!(await prisma.refundRequest.findFirst({ where: { campaignId, status: "PENDING" }, select: { id: true } })); }

// Approve: the held payment is checked, the earner task is created and the campaign goes live (ACTIVE).
adminCampaignsRouter.post("/campaigns/:id/approve", async (req, res) => {
  const adminId = req.authUser!.id;
  const note = z.object({ note: z.string().trim().max(500).optional() }).parse(req.body ?? {}).note;
  const first = await prisma.campaign.findUnique({ where: { id: req.params.id }, select: { advertiserId: true } });
  if (!first) return failure(res, "Campaign not found.", 404, "CAMPAIGN_NOT_FOUND");
  const result = await prisma.$transaction(async tx => {
    await lockUser(tx, first.advertiserId);
    const c = await tx.campaign.findUnique({ where: { id: req.params.id }, include: { advertiser: { select: { status: true } } } });
    if (!c) throw fail("Campaign not found.", 404);
    if (c.status !== "PENDING_APPROVAL") throw fail(`Only a campaign waiting for approval can be approved. This one is ${c.status.toLowerCase().replace(/_/g, " ")}.`, 409);
    if (c.advertiser.status !== AccountStatus.ACTIVE) throw fail("The advertiser's account is not active. Reject this campaign or reactivate the account first.", 409);
    if (c.fundedKobo !== c.budgetKobo || c.fundedKobo < c.unitPriceKobo * c.quantity) throw fail("The campaign's held funds do not match its budget. It cannot be approved.", 409);
    if (c.earnerRewardKobo <= 0 || c.earnerRewardKobo > c.unitPriceKobo) throw fail("The campaign has an invalid earner reward. It cannot be approved.", 409);
    const claimed = await tx.campaign.updateMany({ where: { id: c.id, status: "PENDING_APPROVAL" }, data: { status: "ACTIVE", reviewedById: adminId, reviewedAt: new Date(), reviewReason: note ?? null } });
    if (claimed.count !== 1) throw fail("This campaign was just updated. Refresh and try again.", 409);
    // The earner-facing task. campaignId is unique, so a campaign can only ever have one.
    const task = await tx.task.create({ data: {
      title: c.title, platform: c.platform, engagementType: c.engagementType, targetUrl: c.targetUrl,
      instructions: c.instructions?.trim() || `Complete the ${c.engagementType.toLowerCase().replace(/_/g, " ")} on ${c.platform} using the link, then submit your proof.`,
      rewardKobo: c.earnerRewardKobo, requiredQuantity: c.quantity, campaignId: c.id,
    } });
    await tx.campaignEvent.create({ data: { campaignId: c.id, type: "APPROVED", actorId: adminId, note } });
    await notify(tx, { userId: c.advertiserId, category: "CAMPAIGN", title: "Campaign approved", message: `Your campaign “${c.title}” was approved and is now live.`, entityType: "Campaign", entityId: c.id });
    return { campaign: await tx.campaign.findUniqueOrThrow({ where: { id: c.id } }), taskId: task.id };
  });
  await audit({ actorId: adminId, action: "ADMIN_CAMPAIGN_APPROVED", entityType: "Campaign", entityId: result.campaign.id, ipAddress: req.ip, details: { taskId: result.taskId, note } });
  return success(res, { ...withProgress(result.campaign), taskId: result.taskId }, "Campaign approved and live.");
});

// Reject: a reason is required and the advertiser's full payment is returned (once).
adminCampaignsRouter.post("/campaigns/:id/reject", async (req, res) => {
  const adminId = req.authUser!.id;
  const { reason } = z.object({ reason: z.string().trim().min(5).max(1000) }).parse(req.body);
  const first = await prisma.campaign.findUnique({ where: { id: req.params.id }, select: { advertiserId: true } });
  if (!first) return failure(res, "Campaign not found.", 404, "CAMPAIGN_NOT_FOUND");
  const result = await prisma.$transaction(async tx => {
    await lockUser(tx, first.advertiserId);
    const c = await tx.campaign.findUnique({ where: { id: req.params.id } });
    if (!c) throw fail("Campaign not found.", 404);
    const claimed = await tx.campaign.updateMany({ where: { id: c.id, status: "PENDING_APPROVAL" }, data: { status: "REJECTED", finishedAt: new Date(), reviewedById: adminId, reviewedAt: new Date(), reviewReason: reason } });
    if (claimed.count !== 1) throw fail(`Only a campaign waiting for approval can be rejected. This one is ${c.status.toLowerCase().replace(/_/g, " ")}.`, 409);
    const refundedKobo = await refundUnspentFor(tx, c.id);
    await tx.campaignEvent.create({ data: { campaignId: c.id, type: "REJECTED", actorId: adminId, amountKobo: refundedKobo || null, note: reason } });
    await notify(tx, { userId: c.advertiserId, category: "CAMPAIGN", title: "Campaign rejected", message: `Your campaign “${c.title}” was rejected. Reason: ${reason}${refundedKobo ? ` ${money(refundedKobo)} was returned to your wallet.` : ""}`, entityType: "Campaign", entityId: c.id });
    return { campaign: await tx.campaign.findUniqueOrThrow({ where: { id: c.id } }), refundedKobo };
  });
  await audit({ actorId: adminId, action: "ADMIN_CAMPAIGN_REJECTED", entityType: "Campaign", entityId: result.campaign.id, ipAddress: req.ip, details: { reason, refundedKobo: result.refundedKobo } });
  return success(res, { ...withProgress(result.campaign), refundedKobo: result.refundedKobo }, "Campaign rejected and funds returned.");
});

// Order management: admin may pause, resume or stop a campaign (for example for a policy problem).
// A reason is required; the advertiser is notified. Pause/stop return unspent funds; resume re-reserves them.
adminCampaignsRouter.patch("/campaigns/:id/status", async (req, res) => {
  const adminId = req.authUser!.id;
  const body = z.object({ action: z.enum(["PAUSE", "RESUME", "STOP"]), reason: z.string().trim().min(5).max(1000) }).parse(req.body);
  const first = await prisma.campaign.findUnique({ where: { id: req.params.id }, select: { advertiserId: true } });
  if (!first) return failure(res, "Campaign not found.", 404, "CAMPAIGN_NOT_FOUND");
  const result = await prisma.$transaction(async tx => {
    await lockUser(tx, first.advertiserId);
    return applyCampaignAction(tx, { campaignId: req.params.id, action: body.action, actorId: adminId, byAdmin: true, reason: body.reason });
  });
  await audit({ actorId: adminId, action: `ADMIN_CAMPAIGN_${body.action}`, entityType: "Campaign", entityId: result.campaign.id, ipAddress: req.ip, details: { reason: body.reason, refundedKobo: result.refundedKobo, toppedUpKobo: result.toppedUpKobo } });
  return success(res, { ...withProgress(result.campaign), refundedKobo: result.refundedKobo, toppedUpKobo: result.toppedUpKobo }, "Campaign updated.");
});

// ------------------------------------------------------------------ disputes: refund requests
const refundListSchema = z.object({ status: z.nativeEnum(RefundRequestStatus).optional(), advertiserId: z.string().max(40).optional(), ...pageOf });
adminCampaignsRouter.get("/refund-requests", async (req, res) => {
  const f = refundListSchema.parse(req.query);
  const where: Prisma.RefundRequestWhereInput = { ...(f.status ? { status: f.status } : {}), ...(f.advertiserId ? { advertiserId: f.advertiserId } : {}) };
  const [items, total] = await Promise.all([
    prisma.refundRequest.findMany({ where, skip: (f.page - 1) * f.limit, take: f.limit, orderBy: { createdAt: "asc" }, include: { advertiser: advertiserBrief, campaign: { select: { id: true, title: true, status: true, spentKobo: true, spentRefundedKobo: true } } } }),
    prisma.refundRequest.count({ where }),
  ]);
  return success(res, { items, page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

adminCampaignsRouter.get("/refund-requests/:id", async (req, res) => {
  const r = await prisma.refundRequest.findUnique({ where: { id: req.params.id }, include: { advertiser: advertiserBrief, campaign: true } });
  if (!r) return failure(res, "Refund request not found.", 404, "REFUND_REQUEST_NOT_FOUND");
  const events = await prisma.campaignEvent.findMany({ where: { campaignId: r.campaignId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 500 });
  return success(res, { ...r, campaign: { ...withProgress(r.campaign), expenditure: campaignExpenditure(r.campaign) }, events });
});

// Decide a refund request. Approving credits the advertiser's wallet once; rejecting needs a reason.
adminCampaignsRouter.post("/refund-requests/:id/decision", async (req, res) => {
  const adminId = req.authUser!.id;
  const body = z.object({ decision: z.enum(["APPROVE", "REJECT"]), reason: z.string().trim().max(1000).optional() }).parse(req.body);
  if (body.decision === "REJECT" && (!body.reason || body.reason.length < 5)) return failure(res, "A reason of at least 5 characters is required to reject a refund request.", 422, "REJECTION_REASON_REQUIRED");
  const first = await prisma.refundRequest.findUnique({ where: { id: req.params.id }, select: { advertiserId: true } });
  if (!first) return failure(res, "Refund request not found.", 404, "REFUND_REQUEST_NOT_FOUND");
  const approve = body.decision === "APPROVE";
  if (approve) return failure(res, "Completed engagement spend is not refundable under the current policy. Unspent campaign funds are returned automatically to the advertiser wallet when the campaign is paused, stopped or cancelled.", 409, "SPENT_CAMPAIGN_FUNDS_NOT_REFUNDABLE");
  const out = await prisma.$transaction(async tx => {
    await lockUser(tx, first.advertiserId);
    const r = await resolveRefundRequest(tx, { requestId: req.params.id, adminId, approve, reviewReason: body.reason });
    const req2 = await tx.refundRequest.findUniqueOrThrow({ where: { id: req.params.id }, include: { campaign: { select: { title: true } } } });
    await notify(tx, { userId: req2.advertiserId, category: "CAMPAIGN", title: approve ? "Refund approved" : "Refund request declined",
      message: approve ? `Your refund request of ${money(req2.amountKobo)} for “${req2.campaign.title}” was approved and credited to your wallet.` : `Your refund request for “${req2.campaign.title}” was declined. Reason: ${body.reason}` });
    return { result: r, request: req2 };
  });
  await audit({ actorId: adminId, action: `ADMIN_REFUND_REQUEST_${body.decision}`, entityType: "RefundRequest", entityId: out.request.id, ipAddress: req.ip, details: { reason: body.reason, amountKobo: out.result.amountKobo } });
  return success(res, out.request, approve ? "Refund approved and credited." : "Refund request declined.");
});

// ------------------------------------------------------------------ advertiser management
const advertiserListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.nativeEnum(AccountStatus).optional(),
  sort: z.enum(["createdAt", "username"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  ...pageOf,
});

adminCampaignsRouter.get("/advertisers", async (req, res) => {
  const f = advertiserListSchema.parse(req.query);
  const where: Prisma.UserWhereInput = {
    accountType: AccountType.ADVERTISER,
    ...(f.status ? { status: f.status } : {}),
    ...(f.q ? { OR: [{ username: { contains: f.q, mode: "insensitive" } }, { email: { contains: f.q, mode: "insensitive" } }, { firstName: { contains: f.q, mode: "insensitive" } }, { lastName: { contains: f.q, mode: "insensitive" } }, { id: f.q }] } : {}),
  };
  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, skip: (f.page - 1) * f.limit, take: f.limit, orderBy: [{ [f.sort]: f.order } as Prisma.UserOrderByWithRelationInput, { id: "asc" }], select: { id: true, username: true, email: true, firstName: true, lastName: true, status: true, emailVerifiedAt: true, createdAt: true } }),
    prisma.user.count({ where }),
  ]);
  const ids = users.map(u => u.id);
  const [agg, pending] = await Promise.all([
    prisma.campaign.groupBy({ by: ["advertiserId"], where: { advertiserId: { in: ids }, status: { not: "DRAFT" } }, _count: { _all: true }, _sum: { fundedKobo: true, spentKobo: true } }),
    prisma.campaign.groupBy({ by: ["advertiserId"], where: { advertiserId: { in: ids }, status: "PENDING_APPROVAL" }, _count: { _all: true } }),
  ]);
  const a = new Map(agg.map(r => [r.advertiserId, r])), p = new Map(pending.map(r => [r.advertiserId, r._count._all]));
  return success(res, { items: users.map(u => ({ ...u, campaigns: a.get(u.id)?._count._all ?? 0, pendingCampaigns: p.get(u.id) ?? 0, totalFundedKobo: a.get(u.id)?._sum.fundedKobo ?? 0, totalSpentKobo: a.get(u.id)?._sum.spentKobo ?? 0 })), page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

adminCampaignsRouter.get("/advertisers/:id", async (req, res) => {
  const user = await prisma.user.findFirst({ where: { id: req.params.id, accountType: AccountType.ADVERTISER }, select: { id: true, username: true, email: true, firstName: true, lastName: true, status: true, emailVerifiedAt: true, referralCode: true, referredById: true, createdAt: true } });
  if (!user) return failure(res, "Advertiser not found.", 404, "ADVERTISER_NOT_FOUND");
  const [position, byStatus, totals, recent, pendingRefunds, deposits] = await Promise.all([
    getFinancialPosition(user.id),
    prisma.campaign.groupBy({ by: ["status"], where: { advertiserId: user.id }, _count: { _all: true } }),
    prisma.campaign.aggregate({ where: { advertiserId: user.id, status: { not: "DRAFT" } }, _sum: { fundedKobo: true, spentKobo: true, refundedKobo: true, spentRefundedKobo: true } }),
    prisma.campaign.findMany({ where: { advertiserId: user.id, status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.refundRequest.findMany({ where: { advertiserId: user.id, status: "PENDING" }, orderBy: { createdAt: "asc" } }),
    prisma.walletTransaction.findMany({ where: { userId: user.id, type: "DEPOSIT" }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const t = totals._sum;
  return success(res, {
    advertiser: user,
    wallet: { ledgerBalanceKobo: position.ledgerBalanceKobo, availableBalanceKobo: position.availableBalanceKobo },
    campaignCounts: Object.fromEntries(byStatus.map(r => [r.status, r._count._all])),
    expenditure: campaignExpenditure({ fundedKobo: t.fundedKobo ?? 0, spentKobo: t.spentKobo ?? 0, refundedKobo: t.refundedKobo ?? 0, spentRefundedKobo: t.spentRefundedKobo ?? 0 }),
    recentCampaigns: recent.map(c => ({ ...withProgress(c), expenditure: campaignExpenditure(c) })),
    pendingRefundRequests: pendingRefunds, recentDeposits: deposits,
  });
});

// Activity record: what the advertiser did (audit trail) or what happened to their campaigns (events).
adminCampaignsRouter.get("/advertisers/:id/activity", async (req, res) => {
  const f = z.object({ source: z.enum(["audit", "campaign-events"]).default("audit"), ...pageOf }).parse(req.query);
  const user = await prisma.user.findFirst({ where: { id: req.params.id, accountType: AccountType.ADVERTISER }, select: { id: true } });
  if (!user) return failure(res, "Advertiser not found.", 404, "ADVERTISER_NOT_FOUND");
  if (f.source === "audit") {
    const where = { actorId: user.id };
    const [items, total] = await Promise.all([prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.limit, take: f.limit }), prisma.auditLog.count({ where })]);
    return success(res, { source: f.source, items, page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
  }
  const where = { campaign: { advertiserId: user.id } };
  const [items, total] = await Promise.all([
    prisma.campaignEvent.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (f.page - 1) * f.limit, take: f.limit, include: { campaign: { select: { id: true, title: true } } } }),
    prisma.campaignEvent.count({ where }),
  ]);
  return success(res, { source: f.source, items, page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});
