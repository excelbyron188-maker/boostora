import { Router } from "express";
import { z } from "zod";
import { AccountType, SocialAccountStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { normalizeSocialUsername } from "../lib/pure";
import { lockUser } from "../services/financial";
import { notify } from "../services/notifications";

export const socialAccountsRouter = Router();

const MAX_ACCOUNTS_PER_USER = 10;
const MAX_SUBMISSIONS_PER_ACCOUNT = 3; // first submission + 2 resubmissions

const platform = z.enum([
  "INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X",
  "SNAPCHAT", "TELEGRAM", "THREADS", "WHATSAPP", "LINKEDIN",
  "PINTEREST", "REDDIT", "TWITCH", "DISCORD", "WECHAT",
  "MUSIC", "OTHER",
]);
const username = z.string().min(1).max(64)
  .transform(normalizeSocialUsername)
  .pipe(z.string().min(2, "Username is too short.").max(60).regex(/^[a-z0-9._-]+$/, "Use letters, numbers, dots, underscores or hyphens only."));
const profileUrl = z.string().trim().url().max(300).refine(u => u.startsWith("https://"), "Profile link must start with https://");

const createSchema = z.object({ platform, username, profileUrl: profileUrl.optional() });
const editSchema = z.object({ username: username.optional(), profileUrl: profileUrl.optional() })
  .refine(v => v.username !== undefined || v.profileUrl !== undefined, { message: "Provide a username or profile link to change." });

const earnerOnly = [authenticate, requireRole(AccountType.EARNER)] as const;

// ---- Admin (declared before /:id routes) ----
socialAccountsRouter.get("/admin", authenticate, requireRole(AccountType.ADMIN), async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const status = z.nativeEnum(SocialAccountStatus).safeParse(req.query.status ?? "PENDING");
  if (!status.success) return failure(res, "Invalid status.", 400, "INVALID_STATUS");
  const where = { status: status.data };
  const [items, total] = await Promise.all([
    prisma.socialAccount.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: "asc" }, include: { user: { select: { id: true, username: true, email: true, status: true } } } }),
    prisma.socialAccount.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

socialAccountsRouter.patch("/admin/:id/review", authenticate, requireRole(AccountType.ADMIN), async (req, res) => {
  const body = z.object({ decision: z.enum(["VERIFY", "REJECT"]), reason: z.string().trim().max(500).optional() }).parse(req.body);
  if (body.decision === "REJECT" && !body.reason) return failure(res, "A rejection reason is required.", 422, "REJECTION_REASON_REQUIRED");
  const account = await prisma.socialAccount.findUnique({ where: { id: req.params.id } });
  if (!account) return failure(res, "Social account not found.", 404, "SOCIAL_ACCOUNT_NOT_FOUND");
  if (account.status !== "PENDING") return failure(res, "This account has already been reviewed.", 409, "ALREADY_REVIEWED");

  const verify = body.decision === "VERIFY";
  const updated = await prisma.$transaction(async tx => {
    const claimed = await tx.socialAccount.updateMany({
      where: { id: account.id, status: "PENDING" },
      data: { status: verify ? "VERIFIED" : "REJECTED", rejectionReason: verify ? null : body.reason, reviewedById: req.authUser!.id, reviewedAt: new Date() },
    });
    if (claimed.count !== 1) throw Object.assign(new Error("This account was already reviewed."), { statusCode: 409 });
    await notify(tx, {
      userId: account.userId, category: "ACCOUNT",
      title: verify ? "Social account verified" : "Social account rejected",
      message: verify
        ? `Your ${account.platform} account @${account.username} was approved.`
        : `Your ${account.platform} account @${account.username} was rejected. Reason: ${body.reason}`,
    });
    return tx.socialAccount.findUnique({ where: { id: account.id } });
  });
  await audit({ actorId: req.authUser!.id, action: `SOCIAL_ACCOUNT_${body.decision}`, entityType: "SocialAccount", entityId: account.id, ipAddress: req.ip, details: { reason: body.reason } });
  return success(res, updated, verify ? "Account verified." : "Account rejected.");
});

// ---- Earner ----
socialAccountsRouter.get("/", ...earnerOnly, async (req, res) => {
  const items = await prisma.socialAccount.findMany({ where: { userId: req.authUser!.id }, orderBy: { createdAt: "desc" } });
  return success(res, { items });
});

socialAccountsRouter.get("/eligibility", ...earnerOnly, async (req, res) => {
  const verified = await prisma.socialAccount.findMany({ where: { userId: req.authUser!.id, status: "VERIFIED" }, select: { platform: true }, distinct: ["platform"] });
  return success(res, { verifiedAccountRequiredForTasks: env.REQUIRE_VERIFIED_SOCIAL_ACCOUNT, verifiedPlatforms: verified.map(v => v.platform) });
});

socialAccountsRouter.post("/", ...earnerOnly, async (req, res) => {
  const data = createSchema.parse(req.body);
  const userId = req.authUser!.id;
  const account = await prisma.$transaction(async tx => {
    // Per-user row lock prevents two concurrent requests from exceeding the ten-account cap.
    await lockUser(tx, userId);
    if ((await tx.socialAccount.count({ where: { userId } })) >= MAX_ACCOUNTS_PER_USER) {
      throw Object.assign(new Error(`You can register up to ${MAX_ACCOUNTS_PER_USER} social accounts.`), { statusCode: 409, errorCode: "ACCOUNT_LIMIT_REACHED" });
    }
    const takenByOthers = await tx.socialAccount.findFirst({ where: { platform: data.platform, username: data.username, userId: { not: userId }, status: { in: ["PENDING", "VERIFIED"] } } });
    if (takenByOthers) throw Object.assign(new Error("That account is already registered by another member."), { statusCode: 409, errorCode: "ACCOUNT_ALREADY_REGISTERED" });
    // The partial unique index is the final guard against cross-user races.
    return tx.socialAccount.create({ data: { userId, platform: data.platform, username: data.username, profileUrl: data.profileUrl } });
  });
  await audit({ actorId: userId, action: "SOCIAL_ACCOUNT_ADDED", entityType: "SocialAccount", entityId: account.id, ipAddress: req.ip });
  return success(res, account, "Account submitted for verification.", 201);
});

socialAccountsRouter.patch("/:id", ...earnerOnly, async (req, res) => {
  const data = editSchema.parse(req.body);
  const userId = req.authUser!.id;
  const account = await prisma.socialAccount.findFirst({ where: { id: req.params.id, userId } });
  if (!account) return failure(res, "Social account not found.", 404, "SOCIAL_ACCOUNT_NOT_FOUND");
  if (account.status === "VERIFIED") return failure(res, "A verified account cannot be edited. Remove it and add the new one instead.", 409, "ACCOUNT_VERIFIED");
  if (account.status === "REJECTED" && account.submissionCount >= MAX_SUBMISSIONS_PER_ACCOUNT) return failure(res, "This account has reached the resubmission limit.", 409, "RESUBMISSION_LIMIT");
  const proposedUsername = data.username ?? account.username;
  if (account.status === "REJECTED" || proposedUsername !== account.username) {
    const takenByOthers = await prisma.socialAccount.findFirst({ where: { platform: account.platform, username: proposedUsername, userId: { not: userId }, status: { in: ["PENDING", "VERIFIED"] } } });
    if (takenByOthers) return failure(res, "That account is already registered by another member.", 409, "ACCOUNT_ALREADY_REGISTERED");
  }
  const claimed = await prisma.socialAccount.updateMany({
    where: { id: account.id, userId, status: account.status },
    data: {
      ...(data.username ? { username: data.username } : {}),
      ...(data.profileUrl ? { profileUrl: data.profileUrl } : {}),
      status: "PENDING", rejectionReason: null, reviewedById: null, reviewedAt: null,
      ...(account.status === "REJECTED" ? { submissionCount: { increment: 1 } } : {}),
    },
  });
  if (claimed.count !== 1) return failure(res, "This account changed while you were editing it. Refresh and try again.", 409, "ACCOUNT_CHANGED");
  const updated = await prisma.socialAccount.findUniqueOrThrow({ where: { id: account.id } });
  await audit({ actorId: userId, action: "SOCIAL_ACCOUNT_EDITED", entityType: "SocialAccount", entityId: account.id, ipAddress: req.ip });
  return success(res, updated, "Account updated and sent for verification again.");
});

socialAccountsRouter.post("/:id/resubmit", ...earnerOnly, async (req, res) => {
  const userId = req.authUser!.id;
  const account = await prisma.socialAccount.findFirst({ where: { id: req.params.id, userId } });
  if (!account) return failure(res, "Social account not found.", 404, "SOCIAL_ACCOUNT_NOT_FOUND");
  if (account.status !== "REJECTED") return failure(res, "Only rejected accounts can be resubmitted.", 409, "NOT_REJECTED");
  if (account.submissionCount >= MAX_SUBMISSIONS_PER_ACCOUNT) return failure(res, "This account has reached the resubmission limit.", 409, "RESUBMISSION_LIMIT");
  const takenByOthers = await prisma.socialAccount.findFirst({ where: { platform: account.platform, username: account.username, userId: { not: userId }, status: { in: ["PENDING", "VERIFIED"] } } });
  if (takenByOthers) return failure(res, "That account is already registered by another member.", 409, "ACCOUNT_ALREADY_REGISTERED");
  const claimed = await prisma.socialAccount.updateMany({
    where: { id: account.id, userId, status: "REJECTED" },
    data: { status: "PENDING", rejectionReason: null, reviewedById: null, reviewedAt: null, submissionCount: { increment: 1 } },
  });
  if (claimed.count !== 1) return failure(res, "This account can no longer be resubmitted.", 409, "NOT_REJECTED");
  await audit({ actorId: userId, action: "SOCIAL_ACCOUNT_RESUBMITTED", entityType: "SocialAccount", entityId: account.id, ipAddress: req.ip });
  return success(res, await prisma.socialAccount.findUnique({ where: { id: account.id } }), "Account resubmitted for verification.");
});

socialAccountsRouter.delete("/:id", ...earnerOnly, async (req, res) => {
  const result = await prisma.socialAccount.deleteMany({ where: { id: req.params.id, userId: req.authUser!.id } });
  if (result.count === 0) return failure(res, "Social account not found.", 404, "SOCIAL_ACCOUNT_NOT_FOUND");
  await audit({ actorId: req.authUser!.id, action: "SOCIAL_ACCOUNT_REMOVED", entityType: "SocialAccount", entityId: req.params.id, ipAddress: req.ip });
  return success(res, null, "Account removed.");
});
