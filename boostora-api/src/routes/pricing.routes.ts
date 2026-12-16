import { Router } from "express";
import { z } from "zod";
import { AccountType } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { normalizeEngagementType } from "../lib/pure";
import { pricingMarginKobo } from "../lib/account-rules";
import { getSetting } from "../services/settings";

export const pricingRouter = Router();
const adminOnly = [authenticate, requireRole(AccountType.ADMIN)] as const;
const platform = z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"]);
const engagementType = z.string().min(2).max(40).transform(normalizeEngagementType).pipe(z.string().regex(/^[A-Z0-9_]{2,40}$/, "Use letters, numbers and underscores only."));

const ruleBase = z.object({
  platform, engagementType,
  unitPriceKobo: z.number().int().min(1).max(100_000_000),
  earnerRewardKobo: z.number().int().min(0).max(100_000_000),
  minQuantity: z.number().int().min(1).max(1_000_000).default(10),
  maxQuantity: z.number().int().min(1).max(1_000_000).default(100000),
  isActive: z.boolean().default(true),
});
const checkRule = (v: { earnerRewardKobo?: number; unitPriceKobo?: number; minQuantity?: number; maxQuantity?: number }) =>
  (v.earnerRewardKobo === undefined || v.unitPriceKobo === undefined || v.earnerRewardKobo <= v.unitPriceKobo) &&
  (v.minQuantity === undefined || v.maxQuantity === undefined || v.minQuantity <= v.maxQuantity) &&
  (v.earnerRewardKobo === undefined || v.unitPriceKobo === undefined || pricingMarginKobo({ unitPriceKobo: v.unitPriceKobo, earnerRewardKobo: v.earnerRewardKobo, earnerCommissionBps: getSetting("REFERRAL_EARNER_COMMISSION_BPS"), advertiserCommissionBps: getSetting("REFERRAL_ADVERTISER_COMMISSION_BPS") }) >= 0);
const ruleMessage = { message: "The price must cover the earner reward and both referral commissions; minimum quantity must not exceed maximum." };

// Advertisers (and admins) see active prices. The earner reward is internal and is not shown here.
pricingRouter.get("/", authenticate, requireRole(AccountType.ADVERTISER, AccountType.ADMIN), async (_req, res) => {
  const items = await prisma.pricingRule.findMany({ where: { isActive: true }, orderBy: [{ platform: "asc" }, { engagementType: "asc" }], select: { id: true, platform: true, engagementType: true, unitPriceKobo: true, minQuantity: true, maxQuantity: true } });
  return success(res, { currency: "NGN", items });
});

pricingRouter.get("/admin", ...adminOnly, async (_req, res) => {
  return success(res, { items: await prisma.pricingRule.findMany({ orderBy: [{ platform: "asc" }, { engagementType: "asc" }] }) });
});

pricingRouter.post("/admin", ...adminOnly, async (req, res) => {
  const data = ruleBase.refine(checkRule, ruleMessage).parse(req.body);
  const rule = await prisma.pricingRule.create({ data: { ...data, updatedById: req.authUser!.id } }); // duplicate platform+type -> 409
  await audit({ actorId: req.authUser!.id, action: "PRICING_RULE_CREATED", entityType: "PricingRule", entityId: rule.id, ipAddress: req.ip, details: { ...data } });
  return success(res, rule, "Pricing rule created.", 201);
});

// Changing a price affects new campaigns only. Existing campaigns keep the price they were created with.
pricingRouter.patch("/admin/:id", ...adminOnly, async (req, res) => {
  const patch = ruleBase.pick({ unitPriceKobo: true, earnerRewardKobo: true, minQuantity: true, maxQuantity: true, isActive: true }).partial().parse(req.body);
  const existing = await prisma.pricingRule.findUnique({ where: { id: req.params.id } });
  if (!existing) return failure(res, "Pricing rule not found.", 404, "PRICING_RULE_NOT_FOUND");
  const merged = { ...existing, ...patch };
  if (!checkRule(merged)) return failure(res, ruleMessage.message, 422, "INVALID_PRICING_RULE");
  const rule = await prisma.pricingRule.update({ where: { id: existing.id }, data: { ...patch, updatedById: req.authUser!.id } });
  await audit({ actorId: req.authUser!.id, action: "PRICING_RULE_UPDATED", entityType: "PricingRule", entityId: rule.id, ipAddress: req.ip, details: { before: { unitPriceKobo: existing.unitPriceKobo, earnerRewardKobo: existing.earnerRewardKobo, minQuantity: existing.minQuantity, maxQuantity: existing.maxQuantity, isActive: existing.isActive }, after: patch } });
  return success(res, rule, "Pricing rule updated.");
});
