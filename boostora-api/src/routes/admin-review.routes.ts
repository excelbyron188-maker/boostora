import { Router } from "express";
import { getSetting } from "../services/settings";
import { z } from "zod";
import { AccountType, Prisma, SubmissionStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { notify } from "../services/notifications";
import { reviewSubmission } from "../services/submission-review";
import { refreshRiskScore, userRiskProfile } from "../services/fraud";
import { INVALID_EVIDENCE_CODES, REVIEW_CODES, riskLevelOf, restrictionTransition } from "../lib/fraud-rules";
import { attemptsLeft } from "../lib/task-rules";
import { env } from "../config/env";

/**
 * Stage 14: admin task review queue and fraud monitoring (admin accounts only, checked on the server).
 * Flags come from simple rules (see src/lib/fraud-rules.ts). A flag is a prompt to look closer, not a verdict:
 * nothing here suspends, bans or rejects anyone automatically.
 */
export const adminReviewRouter = Router();
adminReviewRouter.use(authenticate, requireRole(AccountType.ADMIN));

const fail = (message: string, statusCode: number, errorCode?: string) => Object.assign(new Error(message), { statusCode, errorCode });
const id = z.string().min(1).max(40);
const page = z.coerce.number().int().min(1).max(100000).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(25);
const bool = z.enum(["true", "false"]).transform(v => v === "true");
const platformEnum = z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"]);
const LEVEL_RANGE = { LOW: { gte: 1, lte: 2 }, MEDIUM: { gte: 3, lte: 5 }, HIGH: { gte: 6 } } as const;
const DAY = 86_400_000;

// ------------------------------------------------------------------ review queue
const queueSchema = z.object({
  status: z.nativeEnum(SubmissionStatus).default("PENDING"),
  platform: platformEnum.optional(),
  taskId: id.optional(),
  userId: id.optional(),
  flagged: bool.optional(),                                   // true: only submissions with open/confirmed flags
  riskLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  q: z.string().trim().min(1).max(100).optional(),            // earner username/email or task title
  sort: z.enum(["oldest", "newest", "risk"]).default("oldest"),
  page, limit,
});

adminReviewRouter.get("/queue", async (req, res) => {
  const f = queueSchema.parse(req.query);
  const where: Prisma.TaskSubmissionWhereInput = {
    status: f.status,
    ...(f.platform ? { task: { platform: f.platform } } : {}),
    ...(f.taskId ? { taskId: f.taskId } : {}),
    ...(f.userId ? { userId: f.userId } : {}),
    ...(f.riskLevel ? { riskScore: LEVEL_RANGE[f.riskLevel] } : f.flagged === true ? { riskScore: { gt: 0 } } : f.flagged === false ? { riskScore: 0 } : {}),
    ...(f.q ? { OR: [{ user: { username: { contains: f.q, mode: "insensitive" } } }, { user: { email: { contains: f.q, mode: "insensitive" } } }, { task: { title: { contains: f.q, mode: "insensitive" } } }] } : {}),
  };
  const orderBy: Prisma.TaskSubmissionOrderByWithRelationInput[] = f.sort === "risk" ? [{ riskScore: "desc" }, { createdAt: "asc" }] : [{ createdAt: f.sort === "newest" ? "desc" : "asc" }, { id: "asc" }];
  const live = { where: { status: { not: "DISMISSED" as const } } };
  const [items, total, pendingTotal, pendingFlagged] = await Promise.all([
    prisma.taskSubmission.findMany({ where, orderBy, skip: (f.page - 1) * f.limit, take: f.limit, select: {
      id: true, status: true, createdAt: true, rewardKobo: true, riskScore: true, reviewCode: true,
      proofFileKey: true, proofUrl: true, proofUsername: true,
      task: { select: { id: true, title: true, platform: true, engagementType: true, proofType: true } },
      user: { select: { id: true, username: true, status: true } },
      fraudFlags: { ...live, select: { type: true, severity: true, status: true }, orderBy: { severity: "desc" }, take: 5 },
      _count: { select: { fraudFlags: live } },
    } }),
    prisma.taskSubmission.count({ where }),
    prisma.taskSubmission.count({ where: { status: "PENDING" } }),
    prisma.taskSubmission.count({ where: { status: "PENDING", riskScore: { gt: 0 } } }),
  ]);
  return success(res, {
    items: items.map(({ _count, riskScore, proofFileKey, proofUrl, proofUsername, ...s }) => ({
      ...s, riskScore, riskLevel: riskLevelOf(riskScore), flagCount: _count.fraudFlags,
      proof: { hasScreenshot: !!proofFileKey, hasLink: !!proofUrl, username: proofUsername },
      waitingMinutes: s.status === "PENDING" ? Math.floor((Date.now() - s.createdAt.getTime()) / 60_000) : null,
    })),
    page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit), stats: { pendingTotal, pendingFlagged },
  });
});

// ------------------------------------------------------------------ one submission, with everything a reviewer needs
adminReviewRouter.get("/submissions/:id", async (req, res) => {
  const s = await prisma.taskSubmission.findUnique({ where: { id: req.params.id }, include: { task: true, fraudFlags: { orderBy: [{ severity: "desc" }, { createdAt: "asc" }] } } });
  if (!s) return failure(res, "Submission not found.", 404, "SUBMISSION_NOT_FOUND");
  const same: Prisma.TaskSubmissionWhereInput[] = [
    ...(s.proofFileHash ? [{ proofFileHash: s.proofFileHash }] : []),
    ...(s.proofUrl ? [{ proofUrl: s.proofUrl }] : []),
    ...(s.proofUsername ? [{ proofUsername: s.proofUsername, task: { platform: s.task.platform } }] : []),
  ];
  const [profile, attempts, related, ipOthers, trail] = await Promise.all([
    userRiskProfile(s.userId),
    prisma.taskSubmission.findMany({ where: { taskId: s.taskId, userId: s.userId }, orderBy: { createdAt: "asc" }, select: { id: true, status: true, reviewReason: true, reviewCode: true, blocksResubmission: true, createdAt: true, reviewedAt: true } }),
    same.length ? prisma.taskSubmission.findMany({ where: { id: { not: s.id }, status: { not: "CANCELLED" }, OR: same }, orderBy: { createdAt: "desc" }, take: 25, select: { id: true, status: true, taskId: true, createdAt: true, proofFileHash: true, proofUrl: true, proofUsername: true, user: { select: { id: true, username: true } } } }) : [],
    s.submittedIp ? prisma.taskSubmission.findMany({ where: { submittedIp: s.submittedIp, userId: { not: s.userId }, createdAt: { gte: new Date(Date.now() - DAY) } }, distinct: ["userId"], select: { user: { select: { id: true, username: true } } }, take: 25 }) : [],
    prisma.auditLog.findMany({ where: { entityType: "TaskSubmission", entityId: s.id }, orderBy: { createdAt: "asc" }, take: 50, select: { action: true, actorId: true, createdAt: true, details: true } }),
  ]);
  const used = attempts.filter(a => a.status !== "CANCELLED").length;
  const shot = s.proofFileKey ? await prisma.uploadedFile.findUnique({ where: { key: s.proofFileKey }, select: { deletedAt: true, deletingAt: true } }) : null;
  const { proofFileKey, proofFileHash, proofUrl, proofText, proofUsername, submittedIp, ...core } = s;
  return success(res, {
    submission: { ...core, riskLevel: riskLevelOf(s.riskScore), elapsedSecondsAfterStart: s.startedAt ? Math.round((s.createdAt.getTime() - s.startedAt.getTime()) / 1000) : null },
    evidence: {
      screenshot: proofFileKey ? { key: proofFileKey, imageUrl: `/api/uploads/${proofFileKey}`, sha256: proofFileHash, removed: !!shot?.deletedAt || !!shot?.deletingAt } : null, // removed: the image was deleted from storage after the review; only its fingerprint (sha256) is kept // admins can open the image at imageUrl with their sign-in token
      link: proofUrl, username: proofUsername, text: proofText, submittedIp,
    },
    taskRequirement: { proofType: s.task.proofType, targetUrl: s.task.targetUrl, instructions: s.task.instructions },
    flags: s.fraudFlags, earner: profile,
    earnerAttemptsOnThisTask: { attempts, attemptsLeft: attemptsLeft(getSetting("MAX_SUBMISSION_ATTEMPTS"), used) },
    sameProofElsewhere: related, otherEarnersOnSameIpLast24h: ipOthers.map(o => o.user),
    auditTrail: trail,
    reviewCodes: REVIEW_CODES,
  });
});

const decisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(1000).optional(),
  reasonCode: z.enum(REVIEW_CODES).optional(),
  blockResubmission: z.boolean().optional(),   // final rejection: the earner may not try this task again
  acknowledgeFlags: z.boolean().optional(),    // needed to approve past an unresolved HIGH flag or for a restricted earner
});
adminReviewRouter.post("/submissions/:id/decision", async (req, res) => {
  const body = decisionSchema.parse(req.body);
  const result = await reviewSubmission({ submissionId: req.params.id, adminId: req.authUser!.id, ...body, ip: req.ip });
  return success(res, result, body.decision === "APPROVE" ? "Submission approved." : "Submission rejected.");
});

// ------------------------------------------------------------------ flags
const flagListSchema = z.object({
  status: z.enum(["OPEN", "CONFIRMED", "DISMISSED"]).default("OPEN"),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  type: z.string().max(60).optional(),
  userId: id.optional(), submissionId: id.optional(),
  page, limit,
});
adminReviewRouter.get("/flags", async (req, res) => {
  const f = flagListSchema.parse(req.query);
  const where: Prisma.FraudFlagWhereInput = { status: f.status, ...(f.severity ? { severity: f.severity } : {}), ...(f.type ? { type: f.type } : {}), ...(f.userId ? { userId: f.userId } : {}), ...(f.submissionId ? { submissionId: f.submissionId } : {}) };
  const [items, total] = await Promise.all([
    prisma.fraudFlag.findMany({ where, orderBy: [{ severity: "desc" }, { createdAt: "desc" }], skip: (f.page - 1) * f.limit, take: f.limit, include: { user: { select: { id: true, username: true, status: true } }, submission: { select: { id: true, status: true, taskId: true, createdAt: true } } } }),
    prisma.fraudFlag.count({ where }),
  ]);
  return success(res, { items, page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

adminReviewRouter.get("/flags/:id", async (req, res) => {
  const flag = await prisma.fraudFlag.findUnique({ where: { id: req.params.id }, include: { user: { select: { id: true, username: true, status: true } }, submission: { include: { task: { select: { id: true, title: true, platform: true } } } } } });
  if (!flag) return failure(res, "Flag not found.", 404, "FLAG_NOT_FOUND");
  const ev = (flag.evidence ?? {}) as { matchingSubmissionIds?: unknown; rejectedSubmissionIds?: unknown };
  const ids = [...(Array.isArray(ev.matchingSubmissionIds) ? ev.matchingSubmissionIds : []), ...(Array.isArray(ev.rejectedSubmissionIds) ? ev.rejectedSubmissionIds : [])].filter((x): x is string => typeof x === "string").slice(0, 25);
  const matches = ids.length ? await prisma.taskSubmission.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, taskId: true, createdAt: true, user: { select: { id: true, username: true } } } }) : [];
  return success(res, { flag, matchingSubmissions: matches });
});

const flagActionSchema = z.object({ action: z.enum(["CONFIRM", "DISMISS"]), note: z.string().trim().max(1000).optional() })
  .refine(v => v.action === "CONFIRM" || (v.note && v.note.length >= 3), { message: "A note is required to dismiss a flag.", path: ["note"] });
adminReviewRouter.patch("/flags/:id", async (req, res) => {
  const body = flagActionSchema.parse(req.body);
  const flag = await prisma.$transaction(async tx => {
    const claimed = await tx.fraudFlag.updateMany({ where: { id: req.params.id, status: "OPEN" }, data: { status: body.action === "CONFIRM" ? "CONFIRMED" : "DISMISSED", resolvedById: req.authUser!.id, resolvedAt: new Date(), resolutionNote: body.note || null } });
    if (claimed.count !== 1) {
      const exists = await tx.fraudFlag.findUnique({ where: { id: req.params.id }, select: { id: true } });
      throw exists ? fail("This flag was already resolved.", 409, "FLAG_ALREADY_RESOLVED") : fail("Flag not found.", 404, "FLAG_NOT_FOUND");
    }
    const updated = await tx.fraudFlag.findUniqueOrThrow({ where: { id: req.params.id } });
    if (updated.submissionId) await refreshRiskScore(tx, updated.submissionId);
    return updated;
  });
  await audit({ actorId: req.authUser!.id, action: body.action === "CONFIRM" ? "FRAUD_FLAG_CONFIRMED" : "FRAUD_FLAG_DISMISSED", entityType: "FraudFlag", entityId: flag.id, ipAddress: req.ip, details: { type: flag.type, userId: flag.userId, submissionId: flag.submissionId, note: body.note } });
  return success(res, flag, body.action === "CONFIRM" ? "Flag confirmed." : "Flag dismissed.");
});

// ------------------------------------------------------------------ earners: risk profile and restriction
adminReviewRouter.get("/users/:id/risk", async (req, res) => {
  const profile = await userRiskProfile(req.params.id);
  if (!profile) return failure(res, "User not found.", 404, "USER_NOT_FOUND");
  return success(res, profile);
});

const restrictSchema = z.object({ reason: z.string().trim().min(5).max(1000), flagIds: z.array(id).max(50).optional() });
adminReviewRouter.post("/users/:id/restrict", async (req, res) => {
  const body = restrictSchema.parse(req.body);
  const out = await prisma.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: req.params.id }, select: { id: true, accountType: true, status: true } });
    if (!user) throw fail("User not found.", 404, "USER_NOT_FOUND");
    const t = restrictionTransition(user.accountType, user.status, "RESTRICT");
    if (!t.ok) throw fail(t.error, 409, "INVALID_ACCOUNT_STATE");
    const flagIds = [...new Set(body.flagIds ?? [])];
    if (flagIds.length && (await tx.fraudFlag.count({ where: { id: { in: flagIds }, userId: user.id } })) !== flagIds.length) throw fail("One or more flags do not belong to this earner.", 422, "INVALID_FLAGS");
    const claimed = await tx.user.updateMany({ where: { id: user.id, status: "ACTIVE", accountType: "EARNER" }, data: { status: "RESTRICTED" } });
    if (claimed.count !== 1) throw fail("This account changed while you were working. Reload and try again.", 409, "INVALID_ACCOUNT_STATE");
    const record = await tx.accountRestriction.create({ data: { userId: user.id, action: "RESTRICT", reason: body.reason, actorId: req.authUser!.id, flagIds } });
    await notify(tx, { userId: user.id, category: "SECURITY", title: "Your account is restricted", message: "Your account has been restricted while it is reviewed. You can still sign in and see your wallet, but you cannot start tasks, submit proof or request withdrawals. Please contact support." });
    const [pendingSubmissions, pendingWithdrawals] = await Promise.all([tx.taskSubmission.count({ where: { userId: user.id, status: "PENDING" } }), tx.withdrawal.count({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED", "PROCESSING"] } } })]);
    return { record, pendingSubmissions, pendingWithdrawals };
  });
  await audit({ actorId: req.authUser!.id, action: "EARNER_RESTRICTED", entityType: "User", entityId: req.params.id, ipAddress: req.ip, details: { reason: body.reason, flagIds: out.record.flagIds } });
  return success(res, { ...out, note: "Pending submissions and withdrawals are not changed automatically. Review them separately." }, "Account restricted.");
});

const liftSchema = z.object({ note: z.string().trim().min(3).max(1000) });
adminReviewRouter.post("/users/:id/unrestrict", async (req, res) => {
  const body = liftSchema.parse(req.body);
  const record = await prisma.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: req.params.id }, select: { id: true, accountType: true, status: true } });
    if (!user) throw fail("User not found.", 404, "USER_NOT_FOUND");
    const t = restrictionTransition(user.accountType, user.status, "LIFT");
    if (!t.ok) throw fail(t.error, 409, "INVALID_ACCOUNT_STATE");
    const claimed = await tx.user.updateMany({ where: { id: user.id, status: "RESTRICTED", accountType: "EARNER" }, data: { status: "ACTIVE" } });
    if (claimed.count !== 1) throw fail("This account changed while you were working. Reload and try again.", 409, "INVALID_ACCOUNT_STATE");
    const r = await tx.accountRestriction.create({ data: { userId: user.id, action: "LIFT", reason: body.note, actorId: req.authUser!.id, flagIds: [] } });
    await notify(tx, { userId: user.id, category: "SECURITY", title: "Your account restriction was lifted", message: "You can start tasks, submit proof and request withdrawals again." });
    return r;
  });
  await audit({ actorId: req.authUser!.id, action: "EARNER_RESTRICTION_LIFTED", entityType: "User", entityId: req.params.id, ipAddress: req.ip, details: { note: body.note } });
  return success(res, record, "Restriction lifted.");
});

// ------------------------------------------------------------------ monitoring
adminReviewRouter.get("/monitor/summary", async (_req, res) => {
  const week = new Date(Date.now() - 7 * DAY);
  const [bySeverity, byType, pendingTotal, pendingFlagged, pendingHigh, restricted, confirmed7d, restrictions7d] = await Promise.all([
    prisma.fraudFlag.groupBy({ by: ["severity"], where: { status: "OPEN" }, _count: { _all: true } }),
    prisma.fraudFlag.groupBy({ by: ["type"], where: { status: "OPEN" }, _count: { _all: true } }),
    prisma.taskSubmission.count({ where: { status: "PENDING" } }),
    prisma.taskSubmission.count({ where: { status: "PENDING", riskScore: { gt: 0 } } }),
    prisma.taskSubmission.count({ where: { status: "PENDING", riskScore: { gte: 6 } } }),
    prisma.user.count({ where: { status: "RESTRICTED" } }),
    prisma.fraudFlag.count({ where: { status: "CONFIRMED", resolvedAt: { gte: week } } }),
    prisma.accountRestriction.count({ where: { action: "RESTRICT", createdAt: { gte: week } } }),
  ]);
  return success(res, {
    openFlags: { bySeverity: Object.fromEntries(bySeverity.map(g => [g.severity, g._count._all])), byType: Object.fromEntries(byType.map(g => [g.type, g._count._all])) },
    pendingSubmissions: { total: pendingTotal, flagged: pendingFlagged, highRisk: pendingHigh },
    restrictedEarners: restricted, last7Days: { flagsConfirmed: confirmed7d, earnersRestricted: restrictions7d },
  });
});

// The same screenshot, link, username or IP address used by several different earners.
const dupSchema = z.object({ kind: z.enum(["screenshot", "link", "username", "ip"]), days: z.coerce.number().int().min(1).max(90).default(30), minUsers: z.coerce.number().int().min(2).max(100).default(2) });
const DUP_COLUMN = { screenshot: "proofFileHash", link: "proofUrl", username: "proofUsername", ip: "submittedIp" } as const;
adminReviewRouter.get("/monitor/duplicates", async (req, res) => {
  const f = dupSchema.parse(req.query);
  const column = DUP_COLUMN[f.kind];
  const col = Prisma.raw(`"${column}"`); // fixed list above, never user input
  const since = new Date(Date.now() - f.days * DAY);
  const rows = await prisma.$queryRaw<{ value: string; submissions: bigint; users: bigint; lastAt: Date }[]>`
    SELECT ${col} AS value, COUNT(*) AS submissions, COUNT(DISTINCT "userId") AS users, MAX("createdAt") AS "lastAt"
    FROM "TaskSubmission"
    WHERE ${col} IS NOT NULL AND "status" <> 'CANCELLED' AND "createdAt" >= ${since}
    GROUP BY ${col} HAVING COUNT(DISTINCT "userId") >= ${f.minUsers}
    ORDER BY users DESC, submissions DESC LIMIT 50`;
  const values = rows.map(r => r.value);
  const subs = values.length ? await prisma.taskSubmission.findMany({ where: { [column]: { in: values }, status: { not: "CANCELLED" }, createdAt: { gte: since } } as Prisma.TaskSubmissionWhereInput, select: { id: true, status: true, proofFileHash: true, proofUrl: true, proofUsername: true, submittedIp: true, user: { select: { id: true, username: true } } }, take: 1000 }) : [];
  const byValue = new Map<string, Map<string, string>>();
  const subIds = new Map<string, string[]>();
  for (const s of subs) {
    const v = (s as Record<string, any>)[column] as string;
    if (!byValue.has(v)) { byValue.set(v, new Map()); subIds.set(v, []); }
    byValue.get(v)!.set(s.user.id, s.user.username);
    if (subIds.get(v)!.length < 10) subIds.get(v)!.push(s.id);
  }
  return success(res, { kind: f.kind, days: f.days, groups: rows.map(r => ({ value: r.value, submissions: Number(r.submissions), distinctEarners: Number(r.users), lastSeenAt: r.lastAt, earners: [...(byValue.get(r.value) ?? new Map()).entries()].map(([userId, username]) => ({ userId, username })), sampleSubmissionIds: subIds.get(r.value) ?? [] })) });
});

// Earners whose submissions keep being rejected for invalid evidence.
const invalidSchema = z.object({ days: z.coerce.number().int().min(1).max(180).default(30), minCount: z.coerce.number().int().min(1).max(1000).default(2) });
adminReviewRouter.get("/monitor/invalid-evidence", async (req, res) => {
  const f = invalidSchema.parse(req.query);
  const since = new Date(Date.now() - f.days * DAY);
  const base = { status: "REJECTED" as const, reviewCode: { in: [...INVALID_EVIDENCE_CODES] }, reviewedAt: { gte: since } };
  const [groups, breakdown] = await Promise.all([
    prisma.taskSubmission.groupBy({ by: ["userId"], where: base, _count: { _all: true }, _max: { reviewedAt: true }, orderBy: { _count: { userId: "desc" } }, take: 200 }),
    prisma.taskSubmission.groupBy({ by: ["userId", "reviewCode"], where: base, _count: { _all: true } }),
  ]);
  const top = groups.filter(g => g._count._all >= f.minCount).slice(0, 50);
  const users = top.length ? await prisma.user.findMany({ where: { id: { in: top.map(g => g.userId) } }, select: { id: true, username: true, status: true } }) : [];
  const byUser = new Map(users.map(u => [u.id, u]));
  return success(res, { days: f.days, earners: top.map(g => ({ user: byUser.get(g.userId) ?? { id: g.userId }, rejections: g._count._all, lastRejectedAt: g._max.reviewedAt, byReason: Object.fromEntries(breakdown.filter(b => b.userId === g.userId).map(b => [b.reviewCode, b._count._all])) })) });
});
