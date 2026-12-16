import { Router } from "express";
import { getSetting } from "../services/settings";
import { z } from "zod";
import { AccountType, Campaign, CampaignStatus, Prisma, RefundRequestStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { buildDaySeries, sumSeries, windowStart } from "../lib/activity-series";
import { authenticate, requireRole, requireUnrestricted } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { notify } from "../services/notifications";
import { getFinancialPosition, lockUser } from "../services/financial";
import { calculateCampaignCostKobo, normalizeEngagementType, urlMatchesPlatform } from "../lib/pure";
import { CampaignAction, campaignExpenditure, checkIncrease, refundEligibility } from "../lib/campaign-rules";
import { applyCampaignAction } from "../services/campaign-lifecycle";
import { env } from "../config/env";
import { canAdvertiserPerformCampaignAction } from "../lib/campaign-access-rules";

export const campaignsRouter = Router();
const advertiserOnly = [authenticate, requireRole(AccountType.ADVERTISER)] as const;
const money = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });

const platform = z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"]);
const engagementType = z.string().min(2).max(40).transform(normalizeEngagementType);
const quoteSchema = z.object({ platform, engagementType, quantity: z.number().int().min(1).max(1_000_000) });
// Note: there is deliberately no price or budget field. The server calculates the cost from the admin's pricing rules.
const createSchema = quoteSchema.extend({
  title: z.string().trim().min(3).max(120),
  targetUrl: z.string().trim().url().max(500),
  instructions: z.string().trim().max(3000).optional(),
  saveAsDraft: z.boolean().default(false),
}).refine(v => urlMatchesPlatform(v.platform, v.targetUrl), { path: ["targetUrl"], message: "The link must be a secure (https) link on the selected platform." });

type Db = Prisma.TransactionClient | typeof prisma;

/** Looks up the active pricing rule and validates the quantity. All prices come from here. */
async function priceCampaign(db: Db, input: { platform: string; engagementType: string; quantity: number }) {
  const rule = await db.pricingRule.findUnique({ where: { platform_engagementType: { platform: input.platform as any, engagementType: input.engagementType } } });
  if (!rule || !rule.isActive) throw fail("This engagement type is not available for advertising right now.");
  if (input.quantity < rule.minQuantity || input.quantity > rule.maxQuantity) throw fail(`Quantity must be between ${rule.minQuantity.toLocaleString("en-NG")} and ${rule.maxQuantity.toLocaleString("en-NG")}.`);
  const totalKobo = calculateCampaignCostKobo(rule.unitPriceKobo, input.quantity);
  if (totalKobo === null) throw fail("The campaign total is out of range. Reduce the quantity.");
  return { unitPriceKobo: rule.unitPriceKobo, earnerRewardKobo: rule.earnerRewardKobo, totalKobo };
}

/** Debits the campaign cost from the wallet and holds it for the campaign. Caller must hold lockUser() inside a transaction. */
async function fundCampaign(tx: Prisma.TransactionClient, campaign: Campaign, totalKobo: number) {
  const position = await getFinancialPosition(campaign.advertiserId, tx);
  if (totalKobo > position.availableBalanceKobo) throw fail(`Insufficient wallet balance. This campaign costs ${money(totalKobo)} and you have ${money(Math.max(0, position.availableBalanceKobo))} available.`, 402);
  await tx.walletTransaction.create({ data: { userId: campaign.advertiserId, type: "CAMPAIGN_DEBIT", status: "COMPLETED", amountKobo: totalKobo, reference: `CAMPDEBIT-${campaign.id}`, description: `Funds held for campaign “${campaign.title}”`, relatedEntityId: campaign.id } });
}

const withProgress = (c: Campaign) => ({ ...c, remainingQuantity: Math.max(0, c.quantity - c.completedCount), progressPercent: c.quantity ? Math.min(100, Math.floor((c.completedCount / c.quantity) * 100)) : 0, expenditure: campaignExpenditure(c) });

// Price summary before committing. Nothing is saved or charged.
campaignsRouter.post("/quote", ...advertiserOnly, async (req, res) => {
  const input = quoteSchema.parse(req.body);
  const price = await priceCampaign(prisma, input);
  const position = await getFinancialPosition(req.authUser!.id);
  return success(res, {
    platform: input.platform, engagementType: input.engagementType, quantity: input.quantity,
    unitPriceKobo: price.unitPriceKobo, totalKobo: price.totalKobo,
    availableBalanceKobo: position.availableBalanceKobo, sufficientFunds: position.availableBalanceKobo >= price.totalKobo,
    shortfallKobo: Math.max(0, price.totalKobo - position.availableBalanceKobo),
  });
});

// Create a campaign. By default it is priced, paid from the wallet and submitted for approval in one step.
// With saveAsDraft it is saved unpaid and can be submitted later. Optional Idempotency-Key header makes retries safe.
campaignsRouter.post("/", ...advertiserOnly, requireUnrestricted, async (req, res) => {
  const data = createSchema.parse(req.body);
  const advertiserId = req.authUser!.id;
  const rawKey = req.get("Idempotency-Key")?.trim();
  if (rawKey !== undefined && !/^[A-Za-z0-9_-]{8,100}$/.test(rawKey)) return failure(res, "Idempotency-Key must be 8-100 letters, numbers, dashes or underscores.", 400, "INVALID_IDEMPOTENCY_KEY");
  const idempotencyKey = rawKey || null;
  if (idempotencyKey) {
    const existing = await prisma.campaign.findUnique({ where: { advertiserId_idempotencyKey: { advertiserId, idempotencyKey } } });
    if (existing) return success(res, withProgress(existing), "Campaign already created.");
  }
  try {
    const campaign = await prisma.$transaction(async tx => {
      await lockUser(tx, advertiserId); // one money operation per advertiser at a time
      const price = await priceCampaign(tx, data);
      const created = await tx.campaign.create({ data: {
        advertiserId, title: data.title, platform: data.platform, engagementType: data.engagementType, targetUrl: data.targetUrl, instructions: data.instructions,
        quantity: data.quantity, unitPriceKobo: price.unitPriceKobo, earnerRewardKobo: price.earnerRewardKobo, budgetKobo: price.totalKobo, idempotencyKey,
        status: data.saveAsDraft ? CampaignStatus.DRAFT : CampaignStatus.PENDING_APPROVAL,
        ...(data.saveAsDraft ? {} : { fundedKobo: price.totalKobo, submittedAt: new Date() }),
      }});
      await tx.campaignEvent.create({ data: { campaignId: created.id, type: data.saveAsDraft ? "DRAFT_SAVED" : "SUBMITTED", actorId: advertiserId, amountKobo: data.saveAsDraft ? null : price.totalKobo, quantityDelta: data.quantity } });
      if (!data.saveAsDraft) {
        await fundCampaign(tx, created, price.totalKobo);
        await notify(tx, { userId: advertiserId, category: "CAMPAIGN", title: "Campaign submitted", message: `Your campaign “${created.title}” was submitted for approval. ${money(price.totalKobo)} was held from your wallet.`, entityType: "Campaign", entityId: created.id });
      }
      return created;
    });
    await audit({ actorId: advertiserId, action: data.saveAsDraft ? "CAMPAIGN_DRAFT_CREATED" : "CAMPAIGN_CREATED", entityType: "Campaign", entityId: campaign.id, ipAddress: req.ip, details: { totalKobo: campaign.budgetKobo } });
    return success(res, withProgress(campaign), data.saveAsDraft ? "Draft saved. It has not been paid for or submitted." : "Campaign submitted for approval.", 201);
  } catch (error: any) {
    if (error?.code === "P2002" && idempotencyKey) {
      const existing = await prisma.campaign.findUnique({ where: { advertiserId_idempotencyKey: { advertiserId, idempotencyKey } } });
      if (existing) return success(res, withProgress(existing), "Campaign already created.");
    }
    throw error;
  }
});

// Submit a saved draft. It is re-priced at today's rates before payment.
campaignsRouter.post("/:id/submit", ...advertiserOnly, requireUnrestricted, async (req, res) => {
  const advertiserId = req.authUser!.id;
  const campaign = await prisma.$transaction(async tx => {
    await lockUser(tx, advertiserId);
    const draft = await tx.campaign.findFirst({ where: { id: req.params.id, advertiserId, status: CampaignStatus.DRAFT } });
    if (!draft) throw fail("Draft campaign not found.", 404);
    const price = await priceCampaign(tx, draft);
    const claimed = await tx.campaign.updateMany({ where: { id: draft.id, status: CampaignStatus.DRAFT }, data: { status: CampaignStatus.PENDING_APPROVAL, unitPriceKobo: price.unitPriceKobo, earnerRewardKobo: price.earnerRewardKobo, budgetKobo: price.totalKobo, fundedKobo: price.totalKobo, submittedAt: new Date() } });
    if (claimed.count !== 1) throw fail("This draft was already submitted.", 409);
    const updated = await tx.campaign.findUniqueOrThrow({ where: { id: draft.id } });
    await fundCampaign(tx, updated, price.totalKobo);
    await tx.campaignEvent.create({ data: { campaignId: updated.id, type: "SUBMITTED", actorId: advertiserId, amountKobo: price.totalKobo, note: "Draft submitted and paid." } });
    await notify(tx, { userId: advertiserId, category: "CAMPAIGN", title: "Campaign submitted", message: `Your campaign “${updated.title}” was submitted for approval. ${money(price.totalKobo)} was held from your wallet.`, entityType: "Campaign", entityId: updated.id });
    return updated;
  });
  await audit({ actorId: advertiserId, action: "CAMPAIGN_SUBMITTED", entityType: "Campaign", entityId: campaign.id, ipAddress: req.ip, details: { totalKobo: campaign.budgetKobo } });
  return success(res, withProgress(campaign), "Campaign submitted for approval.");
});

// ---------------------------------------------------------------------------------------------
// Stage 11 — listing, search, expenditure, order history, status changes, quantity increases, refunds
// Fixed paths (/summary, /history, /refund-requests) are declared before "/:id" on purpose.
// Every query below is scoped to the signed-in advertiser's id taken from the token, never from the request.
// ---------------------------------------------------------------------------------------------

const SORT_FIELDS = ["createdAt", "budgetKobo", "quantity", "completedCount", "spentKobo"] as const;
const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.string().optional().transform(v => v ? v.split(",").map(x => x.trim().toUpperCase()).filter(Boolean) : []).pipe(z.array(z.nativeEnum(CampaignStatus)).max(9)),
  platform: platform.optional(),
  engagementType: z.string().min(2).max(40).transform(normalizeEngagementType).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(SORT_FIELDS).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

campaignsRouter.get("/", ...advertiserOnly, async (req, res) => {
  const f = listSchema.parse(req.query);
  const where: Prisma.CampaignWhereInput = {
    advertiserId: req.authUser!.id,
    ...(f.status.length ? { status: { in: f.status } } : {}),
    ...(f.platform ? { platform: f.platform } : {}),
    ...(f.engagementType ? { engagementType: f.engagementType } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    ...(f.q ? { OR: [{ title: { contains: f.q, mode: "insensitive" } }, { targetUrl: { contains: f.q, mode: "insensitive" } }, { id: f.q }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.campaign.findMany({ where, skip: (f.page - 1) * f.limit, take: f.limit, orderBy: [{ [f.sort]: f.order } as Prisma.CampaignOrderByWithRelationInput, { id: "desc" }] }),
    prisma.campaign.count({ where }),
  ]);
  return success(res, { items: items.map(withProgress), page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

// Totals across all of the advertiser's campaigns.
campaignsRouter.get("/summary", ...advertiserOnly, async (req, res) => {
  const advertiserId = req.authUser!.id;
  const [byStatus, totals, pendingRefunds] = await Promise.all([
    prisma.campaign.groupBy({ by: ["status"], where: { advertiserId }, _count: { _all: true } }),
    prisma.campaign.aggregate({ where: { advertiserId, status: { not: CampaignStatus.DRAFT } }, _sum: { fundedKobo: true, spentKobo: true, refundedKobo: true, spentRefundedKobo: true, quantity: true, completedCount: true } }),
    prisma.refundRequest.count({ where: { advertiserId, status: "PENDING" } }),
  ]);
  const t = totals._sum;
  const exp = campaignExpenditure({ fundedKobo: t.fundedKobo ?? 0, spentKobo: t.spentKobo ?? 0, refundedKobo: t.refundedKobo ?? 0, spentRefundedKobo: t.spentRefundedKobo ?? 0 });
  const counts: Record<string, number> = {};
  for (const row of byStatus) counts[row.status] = row._count._all;
  return success(res, {
    campaignCounts: counts, totalCampaigns: byStatus.reduce((n, r) => n + r._count._all, 0),
    totalQuantity: t.quantity ?? 0, totalCompleted: t.completedCount ?? 0,
    expenditure: exp, pendingRefundRequests: pendingRefunds,
  });
});

// Approved engagements per day across the advertiser's own campaigns (read only; counts only, no money).
// Same rule as the campaign progress counter: a submission on the campaign's task that was approved. Daily buckets are UTC.
const activitySchema = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });
campaignsRouter.get("/activity", ...advertiserOnly, async (req, res) => {
  const { days } = activitySchema.parse(req.query);
  const advertiserId = req.authUser!.id;
  const since = windowStart(days);
  const rows = await prisma.$queryRaw<{ day: Date; n: bigint }[]>`SELECT date_trunc('day', s."reviewedAt") AS day, COUNT(*) AS n FROM "TaskSubmission" s JOIN "Task" t ON t."id" = s."taskId" JOIN "Campaign" c ON c."id" = t."campaignId" WHERE c."advertiserId" = ${advertiserId} AND s."status" = 'APPROVED' AND s."reviewedAt" >= ${since} GROUP BY 1 ORDER BY 1`;
  const engagements = buildDaySeries(rows.map(r => ({ day: r.day, count: Number(r.n) })), days);
  return success(res, { periodDays: days, since, timezoneNote: "Daily buckets are in UTC.", engagements, totals: { engagements: sumSeries(engagements).count } });
});

// Order history across all campaigns (newest first).
campaignsRouter.get("/history", ...advertiserOnly, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const where = { campaign: { advertiserId: req.authUser!.id } };
  const [items, total] = await Promise.all([
    prisma.campaignEvent.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: { campaign: { select: { id: true, title: true, platform: true, engagementType: true } } } }),
    prisma.campaignEvent.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

const refundListSchema = z.object({
  status: z.nativeEnum(RefundRequestStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

campaignsRouter.get("/refund-requests", ...advertiserOnly, async (req, res) => {
  const f = refundListSchema.parse(req.query);
  const where = { advertiserId: req.authUser!.id, ...(f.status ? { status: f.status } : {}) };
  const [items, total] = await Promise.all([
    prisma.refundRequest.findMany({ where, skip: (f.page - 1) * f.limit, take: f.limit, orderBy: { createdAt: "desc" }, include: { campaign: { select: { id: true, title: true, platform: true, engagementType: true } } } }),
    prisma.refundRequest.count({ where }),
  ]);
  return success(res, { items, page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

campaignsRouter.get("/refund-requests/:requestId", ...advertiserOnly, async (req, res) => {
  const r = await prisma.refundRequest.findFirst({ where: { id: req.params.requestId, advertiserId: req.authUser!.id }, include: { campaign: { select: { id: true, title: true, status: true } } } });
  if (!r) return failure(res, "Refund request not found.", 404, "REFUND_REQUEST_NOT_FOUND");
  return success(res, r);
});

// The advertiser can withdraw a request that has not been reviewed yet.
campaignsRouter.post("/refund-requests/:requestId/cancel", ...advertiserOnly, async (req, res) => {
  const advertiserId = req.authUser!.id;
  const result = await prisma.$transaction(async tx => {
    const claimed = await tx.refundRequest.updateMany({ where: { id: req.params.requestId, advertiserId, status: "PENDING" }, data: { status: "CANCELLED" } });
    if (claimed.count !== 1) throw fail("Only a refund request that is still waiting for review can be cancelled.", 409);
    const r = await tx.refundRequest.findUniqueOrThrow({ where: { id: req.params.requestId } });
    await tx.campaignEvent.create({ data: { campaignId: r.campaignId, type: "REFUND_REQUEST_CANCELLED", actorId: advertiserId, amountKobo: r.amountKobo } });
    return r;
  });
  await audit({ actorId: advertiserId, action: "CAMPAIGN_REFUND_REQUEST_CANCELLED", entityType: "RefundRequest", entityId: result.id, ipAddress: req.ip });
  return success(res, result, "Refund request cancelled.");
});

campaignsRouter.get("/:id", ...advertiserOnly, async (req, res) => {
  const c = await prisma.campaign.findFirst({ where: { id: req.params.id, advertiserId: req.authUser!.id } });
  if (!c) return failure(res, "Campaign not found.", 404, "CAMPAIGN_NOT_FOUND");
  const pending = await prisma.refundRequest.findFirst({ where: { campaignId: c.id, status: "PENDING" } });
  return success(res, { ...withProgress(c), refund: { ...refundEligibility(c, new Date(), getSetting("REFUND_WINDOW_DAYS"), !!pending), pendingRequestId: pending?.id ?? null } });
});

// History of one campaign.
campaignsRouter.get("/:id/history", ...advertiserOnly, async (req, res) => {
  const c = await prisma.campaign.findFirst({ where: { id: req.params.id, advertiserId: req.authUser!.id }, select: { id: true } });
  if (!c) return failure(res, "Campaign not found.", 404, "CAMPAIGN_NOT_FOUND");
  const events = await prisma.campaignEvent.findMany({ where: { campaignId: c.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 500 });
  return success(res, { items: events });
});

const PAST: Record<CampaignAction, string> = { PAUSE: "paused", RESUME: "resumed", CANCEL: "cancelled", STOP: "stopped" };

// PAUSE / RESUME / CANCEL / STOP (shared logic in services/campaign-lifecycle.ts).
// CANCEL is only for campaigns that have not received any engagements and have no submissions under review.
// PAUSE, CANCEL and STOP return unspent held funds to the advertiser wallet. RESUME re-funds from that wallet.
campaignsRouter.patch("/:id/status", ...advertiserOnly, async (req, res, next) => {
  const action = z.enum(["PAUSE", "RESUME", "CANCEL", "STOP"]).parse(req.body?.action);
  if (!canAdvertiserPerformCampaignAction(req.authUser?.status ?? "", action)) return requireUnrestricted(req, res, next);
  const advertiserId = req.authUser!.id;
  const result = await prisma.$transaction(async tx => {
    await lockUser(tx, advertiserId);
    return applyCampaignAction(tx, { campaignId: req.params.id, advertiserId, action, actorId: advertiserId, byAdmin: false });
  });
  await audit({ actorId: advertiserId, action: `CAMPAIGN_${action}`, entityType: "Campaign", entityId: result.campaign.id, ipAddress: req.ip, details: { refundedKobo: result.refundedKobo } });
  return success(res, { ...withProgress(result.campaign), refundedKobo: result.refundedKobo }, `Campaign ${PAST[action]}.`);
});

// Add engagements to an existing campaign. The extra quantity is charged at the campaign's own
// locked-in price (not a price from the client) and the pricing rule must still be active.
// An Idempotency-Key header makes a retry safe: the same key never charges twice.
const increaseSchema = z.object({ additionalQuantity: z.number().int().min(1).max(1_000_000) });
campaignsRouter.post("/:id/increase", ...advertiserOnly, requireUnrestricted, async (req, res) => {
  const { additionalQuantity } = increaseSchema.parse(req.body);
  const advertiserId = req.authUser!.id;
  const rawKey = req.get("Idempotency-Key")?.trim();
  if (rawKey !== undefined && !/^[A-Za-z0-9_-]{8,100}$/.test(rawKey)) return failure(res, "Idempotency-Key must be 8-100 letters, numbers, dashes or underscores.", 400, "INVALID_IDEMPOTENCY_KEY");
  const idempotencyKey = rawKey || null;
  try {
    const out = await prisma.$transaction(async tx => {
      await lockUser(tx, advertiserId);
      const c = await tx.campaign.findFirst({ where: { id: req.params.id, advertiserId } });
      if (!c) throw fail("Campaign not found.", 404);
      if (idempotencyKey) {
        const seen = await tx.campaignEvent.findUnique({ where: { campaignId_idempotencyKey: { campaignId: c.id, idempotencyKey } } });
        if (seen) return { campaign: c, costKobo: seen.amountKobo ?? 0, repeated: true };
      }
      const rule = await tx.pricingRule.findUnique({ where: { platform_engagementType: { platform: c.platform, engagementType: c.engagementType } } });
      if (!rule || !rule.isActive) throw fail("This engagement type is not available for advertising right now.");
      const check = checkIncrease(c, additionalQuantity, rule.maxQuantity, c.unitPriceKobo);
      if ("error" in check) throw fail(check.error, 409);
      const position = await getFinancialPosition(advertiserId, tx);
      if (check.costKobo > position.availableBalanceKobo) throw fail(`Insufficient wallet balance. Adding ${additionalQuantity.toLocaleString("en-NG")} costs ${money(check.costKobo)} and you have ${money(Math.max(0, position.availableBalanceKobo))} available.`, 402);
      const event = await tx.campaignEvent.create({ data: { campaignId: c.id, type: "QUANTITY_INCREASED", actorId: advertiserId, amountKobo: check.costKobo, quantityDelta: additionalQuantity, idempotencyKey, note: `Quantity ${c.quantity.toLocaleString("en-NG")} → ${check.newQuantity.toLocaleString("en-NG")}` } });
      await tx.walletTransaction.create({ data: { userId: advertiserId, type: "CAMPAIGN_DEBIT", status: "COMPLETED", amountKobo: check.costKobo, reference: `CAMPINC-${event.id}`, description: `Funds held for ${additionalQuantity.toLocaleString("en-NG")} more on campaign “${c.title}”`, relatedEntityId: c.id } });
      const updated = await tx.campaign.update({ where: { id: c.id }, data: { quantity: check.newQuantity, budgetKobo: c.budgetKobo + check.costKobo, fundedKobo: c.fundedKobo + check.costKobo } });
      await tx.task.updateMany({ where: { campaignId: c.id }, data: { requiredQuantity: check.newQuantity } }); // earners see the extra spots
      await notify(tx, { userId: advertiserId, category: "CAMPAIGN", title: "Campaign quantity increased", message: `Added ${additionalQuantity.toLocaleString("en-NG")} to “${c.title}”. ${money(check.costKobo)} was held from your wallet.`, entityType: "Campaign", entityId: c.id });
      return { campaign: updated, costKobo: check.costKobo, repeated: false };
    });
    if (!out.repeated) await audit({ actorId: advertiserId, action: "CAMPAIGN_QUANTITY_INCREASED", entityType: "Campaign", entityId: out.campaign.id, ipAddress: req.ip, details: { additionalQuantity, costKobo: out.costKobo } });
    return success(res, { ...withProgress(out.campaign), chargedKobo: out.costKobo }, out.repeated ? "Quantity already increased." : "Campaign quantity increased.");
  } catch (error: any) {
    if (error?.code === "P2002" && idempotencyKey) { // two identical requests raced; the other one won
      const c = await prisma.campaign.findFirst({ where: { id: req.params.id, advertiserId } });
      if (c) return success(res, withProgress(c), "Quantity already increased.");
    }
    throw error;
  }
});

campaignsRouter.get("/:id/refund-eligibility", ...advertiserOnly, async (req, res) => {
  const c = await prisma.campaign.findFirst({ where: { id: req.params.id, advertiserId: req.authUser!.id } });
  if (!c) return failure(res, "Campaign not found.", 404, "CAMPAIGN_NOT_FOUND");
  const pending = await prisma.refundRequest.findFirst({ where: { campaignId: c.id, status: "PENDING" } });
  return success(res, { ...refundEligibility(c, new Date(), getSetting("REFUND_WINDOW_DAYS"), !!pending), pendingRequestId: pending?.id ?? null });
});

// The current business policy does not allow refunds of completed engagement spend.
// Unspent funds are credited automatically to the advertiser wallet on pause, stop or cancel.
campaignsRouter.post("/:id/refund-requests", ...advertiserOnly, async (_req, res) => {
  return failure(res, "Refunds of completed engagement spend are not available. Unspent campaign funds are returned automatically to your wallet when you pause, stop or cancel a campaign.", 409, "SPENT_CAMPAIGN_FUNDS_NOT_REFUNDABLE");
});
