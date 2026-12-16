import { Router } from "express";
import { getSetting } from "../services/settings";
import { z } from "zod";
import { AccountType, Prisma, SubmissionStatus, TaskStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { authenticate, requireRole, requireUnrestricted } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { notify } from "../services/notifications";
import { hasVerifiedSocialAccount } from "../services/social-accounts";
import { settleCampaignSubmission } from "../services/campaign-funds";
import { releaseSpot } from "../services/task-spots";
import { buildDaySeries, sumSeries, windowStart } from "../lib/activity-series";
import { attemptsLeft, checkStartTiming, myTaskStatus, normalizeProofUrl, proofRequirementsText, proofUsernameOf, validateProof } from "../lib/task-rules";
import { purgeProofForSubmissionSafely } from "../services/proof-cleanup";
import { isUploadUsable, uploadPurposeMatches } from "../lib/storage-rules";
import { normalizeEngagementType, urlMatchesPlatform } from "../lib/pure";
import { scanSubmissionSafely } from "../services/fraud";

export const tasksRouter = Router();
const platform = z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"]);
const SLOT_STATUSES = [SubmissionStatus.PENDING, SubmissionStatus.APPROVED];
const ATTEMPT_STATUSES = [SubmissionStatus.PENDING, SubmissionStatus.APPROVED, SubmissionStatus.REJECTED]; // cancelled attempts do not count
const notExpired = (): Prisma.TaskWhereInput => ({ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] });
const earnerOnly = [authenticate, requireRole(AccountType.EARNER)] as const;
const earnerActive = [authenticate, requireRole(AccountType.EARNER), requireUnrestricted] as const; // restricted earners can look, not act

// What an earner may see of a submission. Risk scores, flags and IP addresses are internal and never returned here.
const earnerSubmissionFields = { id: true, taskId: true, proofText: true, proofUrl: true, proofFileKey: true, status: true, reviewReason: true, reviewCode: true, blocksResubmission: true, rewardKobo: true, startedAt: true, createdAt: true, reviewedAt: true, updatedAt: true } as const;
const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });

const taskCard = { id: true, title: true, platform: true, engagementType: true, targetUrl: true, instructions: true, rewardKobo: true, requiredQuantity: true, takenCount: true, proofType: true, status: true, expiresAt: true, createdAt: true } as const;
const withSpots = <T extends { requiredQuantity: number; takenCount: number; proofType: string }>(t: T) => ({ ...t, spotsLeft: Math.max(0, t.requiredQuantity - t.takenCount), proofRequirements: proofRequirementsText(t.proofType) });

// ------------------------------------------------------------------ marketplace
const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  search: z.string().trim().max(100).optional(), // older name for q
  platform: platform.optional(),
  engagementType: z.string().min(2).max(40).transform(normalizeEngagementType).optional(),
  minRewardKobo: z.coerce.number().int().min(0).optional(),
  maxRewardKobo: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["newest", "reward_desc", "reward_asc", "expiring"]).default("newest"),
  hideFull: z.enum(["true", "false"]).default("true").transform(v => v === "true"),  // hide tasks with no spots left
  hideMine: z.enum(["true", "false"]).default("false").transform(v => v === "true"), // hide tasks I already have pending/approved
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const ORDER: Record<string, Prisma.TaskOrderByWithRelationInput[]> = {
  newest: [{ createdAt: "desc" }, { id: "desc" }],
  reward_desc: [{ rewardKobo: "desc" }, { id: "desc" }],
  reward_asc: [{ rewardKobo: "asc" }, { id: "desc" }],
  expiring: [{ expiresAt: { sort: "asc", nulls: "last" } }, { id: "desc" }],
};
/** Tasks an earner could see right now. */
const openTasks = (): Prisma.TaskWhereInput => ({ status: TaskStatus.AVAILABLE, AND: [notExpired()] });

tasksRouter.get("/", ...earnerOnly, async (req, res) => {
  const f = listSchema.parse(req.query);
  const userId = req.authUser!.id, q = f.q ?? f.search;
  const where: Prisma.TaskWhereInput = {
    status: TaskStatus.AVAILABLE,
    AND: [
      notExpired(),
      ...(f.platform ? [{ platform: f.platform }] : []),
      ...(f.engagementType ? [{ engagementType: f.engagementType }] : []),
      ...(f.minRewardKobo !== undefined || f.maxRewardKobo !== undefined ? [{ rewardKobo: { ...(f.minRewardKobo !== undefined ? { gte: f.minRewardKobo } : {}), ...(f.maxRewardKobo !== undefined ? { lte: f.maxRewardKobo } : {}) } }] : []),
      ...(q ? [{ OR: [{ title: { contains: q, mode: "insensitive" as const } }, { instructions: { contains: q, mode: "insensitive" as const } }] }] : []),
      ...(f.hideFull ? [{ takenCount: { lt: prisma.task.fields.requiredQuantity } }] : []),
      ...(f.hideMine ? [{ submissions: { none: { userId, status: { in: SLOT_STATUSES } } } }] : []),
    ],
  };
  const [items, total] = await Promise.all([
    prisma.task.findMany({ where, skip: (f.page - 1) * f.limit, take: f.limit, orderBy: ORDER[f.sort], select: taskCard }),
    prisma.task.count({ where }),
  ]);
  const ids = items.map(i => i.id);
  const [subs, starts] = await Promise.all([
    prisma.taskSubmission.findMany({ where: { userId, taskId: { in: ids } }, orderBy: { createdAt: "desc" }, select: { taskId: true, status: true, createdAt: true } }),
    prisma.taskStart.findMany({ where: { userId, taskId: { in: ids } }, select: { taskId: true, status: true, startedAt: true } }),
  ]);
  const latest = new Map<string, { status: string; createdAt: Date }>();
  for (const s of subs) if (!latest.has(s.taskId)) latest.set(s.taskId, s);
  const startBy = new Map(starts.map(s => [s.taskId, s]));
  return success(res, { items: items.map(i => ({ ...withSpots(i), myStatus: myTaskStatus(latest.get(i.id), startBy.get(i.id)) })), page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

// Platform categories with how many tasks are open in each.
tasksRouter.get("/categories", ...earnerOnly, async (_req, res) => {
  const rows = await prisma.task.groupBy({ by: ["platform", "engagementType"], where: { ...openTasks(), takenCount: { lt: prisma.task.fields.requiredQuantity } }, _count: { _all: true }, _min: { rewardKobo: true }, _max: { rewardKobo: true } });
  return success(res, rows.map(r => ({ platform: r.platform, engagementType: r.engagementType, tasks: r._count._all, minRewardKobo: r._min.rewardKobo, maxRewardKobo: r._max.rewardKobo })));
});

// ------------------------------------------------------------------ my history
tasksRouter.get("/me/summary", ...earnerOnly, async (req, res) => {
  const userId = req.authUser!.id;
  const [groups, approved, pending] = await Promise.all([
    prisma.taskSubmission.groupBy({ by: ["status"], where: { userId }, _count: { _all: true } }),
    prisma.taskSubmission.aggregate({ where: { userId, status: "APPROVED" }, _sum: { rewardKobo: true } }),
    prisma.taskSubmission.aggregate({ where: { userId, status: "PENDING" }, _sum: { rewardKobo: true } }),
  ]);
  const counts: Record<string, number> = {};
  for (const g of groups) counts[g.status] = g._count._all;
  return success(res, { counts, approvedRewardKobo: approved._sum.rewardKobo ?? 0, pendingRewardKobo: pending._sum.rewardKobo ?? 0 }); // pending reward is not spendable
});

// Day-by-day approved work and submissions for the signed-in earner (read only; the wallet remains the source of truth for money).
// "Approved" uses the same rule as /me/summary (status APPROVED, reward = the submission's rewardKobo). Daily buckets are UTC.
const activitySchema = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });
tasksRouter.get("/me/activity", ...earnerOnly, async (req, res) => {
  const { days } = activitySchema.parse(req.query);
  const userId = req.authUser!.id;
  const since = windowStart(days);
  const [approvedRows, submittedRows] = await Promise.all([
    prisma.$queryRaw<{ day: Date; n: bigint; kobo: bigint }[]>`SELECT date_trunc('day', "reviewedAt") AS day, COUNT(*) AS n, COALESCE(SUM("rewardKobo"), 0) AS kobo FROM "TaskSubmission" WHERE "userId" = ${userId} AND "status" = 'APPROVED' AND "reviewedAt" >= ${since} GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ day: Date; n: bigint }[]>`SELECT date_trunc('day', "createdAt") AS day, COUNT(*) AS n FROM "TaskSubmission" WHERE "userId" = ${userId} AND "createdAt" >= ${since} GROUP BY 1 ORDER BY 1`,
  ]);
  const approved = buildDaySeries(approvedRows.map(r => ({ day: r.day, count: Number(r.n), kobo: Number(r.kobo) })), days);
  const submitted = buildDaySeries(submittedRows.map(r => ({ day: r.day, count: Number(r.n) })), days);
  const a = sumSeries(approved);
  return success(res, { periodDays: days, since, timezoneNote: "Daily buckets are in UTC.", approved, submitted, totals: { approvedCount: a.count, approvedRewardKobo: a.kobo, submittedCount: sumSeries(submitted).count } });
});

const historySchema = z.object({ status: z.nativeEnum(SubmissionStatus).optional(), taskId: z.string().max(40).optional(), platform: platform.optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) });
tasksRouter.get("/me/submissions", ...earnerOnly, async (req, res) => {
  const f = historySchema.parse(req.query);
  const where: Prisma.TaskSubmissionWhereInput = { userId: req.authUser!.id, ...(f.status ? { status: f.status } : {}), ...(f.taskId ? { taskId: f.taskId } : {}), ...(f.platform ? { task: { platform: f.platform } } : {}) };
  const [items, total] = await Promise.all([
    prisma.taskSubmission.findMany({ where, select: { ...earnerSubmissionFields, task: { select: { title: true, platform: true, engagementType: true, targetUrl: true } } }, skip: (f.page - 1) * f.limit, take: f.limit, orderBy: { createdAt: "desc" } }),
    prisma.taskSubmission.count({ where }),
  ]);
  return success(res, { items, page: f.page, limit: f.limit, total, pages: Math.ceil(total / f.limit) });
});

tasksRouter.get("/me/submissions/:id", ...earnerOnly, async (req, res) => {
  const s = await prisma.taskSubmission.findFirst({ where: { id: req.params.id, userId: req.authUser!.id }, select: { ...earnerSubmissionFields, task: { select: { id: true, title: true, platform: true, engagementType: true, targetUrl: true, proofType: true } } } });
  if (!s) return failure(res, "Submission not found.", 404, "SUBMISSION_NOT_FOUND");
  return success(res, s);
});

// Withdraw a submission that has not been reviewed yet. Gives the spot back; no money moves.
tasksRouter.post("/submissions/:id/cancel", ...earnerOnly, async (req, res) => {
  const userId = req.authUser!.id;
  const out = await prisma.$transaction(async tx => {
    const claimed = await tx.taskSubmission.updateMany({ where: { id: req.params.id, userId, status: SubmissionStatus.PENDING }, data: { status: SubmissionStatus.CANCELLED, reviewReason: "Cancelled by the earner." } });
    if (claimed.count !== 1) throw fail("Only a submission that is still waiting for review can be cancelled.", 409);
    const s = await tx.taskSubmission.findUniqueOrThrow({ where: { id: req.params.id }, select: earnerSubmissionFields });
    await releaseSpot(tx, s.taskId);
    await settleCampaignSubmission(tx, { id: s.id, taskId: s.taskId }, false); // frees held advertiser funds if the campaign was already stopped
    return s;
  });
  await audit({ actorId: userId, action: "TASK_SUBMISSION_CANCELLED", entityType: "TaskSubmission", entityId: out.id, ipAddress: req.ip });
  await purgeProofForSubmissionSafely(out.id); // a cancelled submission will never be reviewed, so its screenshot is not needed
  return success(res, out, "Submission cancelled.");
});

// ------------------------------------------------------------------ one task
tasksRouter.get("/:taskId", ...earnerOnly, async (req, res) => {
  const userId = req.authUser!.id;
  const task = await prisma.task.findFirst({ where: { id: req.params.taskId, ...openTasks() }, select: taskCard });
  if (!task) return failure(res, "Task not found.", 404, "TASK_NOT_FOUND");
  const [mine, start] = await Promise.all([
    prisma.taskSubmission.findMany({ where: { taskId: task.id, userId }, orderBy: { createdAt: "desc" }, select: { id: true, status: true, reviewReason: true, reviewCode: true, blocksResubmission: true, rewardKobo: true, proofText: true, proofUrl: true, proofFileKey: true, createdAt: true, reviewedAt: true } }),
    prisma.taskStart.findUnique({ where: { taskId_userId: { taskId: task.id, userId } } }),
  ]);
  const used = mine.filter(s => ATTEMPT_STATUSES.includes(s.status as any)).length;
  const base = withSpots(task);
  let canStart = true, reason: string | null = null;
  if (mine.some(s => SLOT_STATUSES.includes(s.status as any))) { canStart = false; reason = "You already submitted this task."; }
  else if (mine.some(s => s.blocksResubmission)) { canStart = false; reason = "A reviewer closed this task for you. You cannot try it again."; }
  else if (base.spotsLeft <= 0) { canStart = false; reason = "This task has no spots left."; }
  else if (attemptsLeft(getSetting("MAX_SUBMISSION_ATTEMPTS"), used) <= 0) { canStart = false; reason = "You have used all your attempts for this task."; }
  const activeStart = start && start.status === "STARTED" ? start : null;
  return success(res, {
    ...base, myStatus: myTaskStatus(mine[0], start ?? undefined),
    attemptsLeft: attemptsLeft(getSetting("MAX_SUBMISSION_ATTEMPTS"), used), canStart, cannotStartReason: reason,
    myStart: activeStart ? { startedAt: activeStart.startedAt, earliestSubmitAt: new Date(activeStart.startedAt.getTime() + env.TASK_MIN_SECONDS * 1000), expiresAt: new Date(activeStart.startedAt.getTime() + env.TASK_START_WINDOW_MINUTES * 60_000) } : null,
    mySubmissions: mine,
  });
});

// Step 1 of the workflow: press Start. Submitting proof needs a recent start.
tasksRouter.post("/:taskId/start", ...earnerActive, async (req, res) => {
  const userId = req.authUser!.id;
  const out = await prisma.$transaction(async tx => {
    const task = await tx.task.findFirst({ where: { id: req.params.taskId, ...openTasks() } });
    if (!task) throw fail("This task is not currently available.", 404);
    if (task.takenCount >= task.requiredQuantity) throw fail("This task has no spots left.", 409);
    const subs = await tx.taskSubmission.findMany({ where: { taskId: task.id, userId }, select: { status: true, blocksResubmission: true } });
    if (subs.some(s => SLOT_STATUSES.includes(s.status as any))) throw fail("You already submitted this task.", 409);
    if (subs.some(s => s.blocksResubmission)) throw fail("A reviewer closed this task for you. You cannot try it again.", 409);
    if (attemptsLeft(getSetting("MAX_SUBMISSION_ATTEMPTS"), subs.filter(s => ATTEMPT_STATUSES.includes(s.status as any)).length) <= 0) throw fail("You have used all your attempts for this task.", 409);
    const now = new Date();
    const existing = await tx.taskStart.findUnique({ where: { taskId_userId: { taskId: task.id, userId } } });
    // Pressing Start again keeps the original time while it is still valid, so it cannot be used to dodge the minimum wait.
    const stillValid = existing && existing.status === "STARTED" && now.getTime() - existing.startedAt.getTime() <= env.TASK_START_WINDOW_MINUTES * 60_000;
    const start = stillValid ? existing! : await tx.taskStart.upsert({ where: { taskId_userId: { taskId: task.id, userId } }, create: { taskId: task.id, userId, startedAt: now }, update: { status: "STARTED", startedAt: now } });
    return { start, task };
  });
  return success(res, { taskId: out.task.id, targetUrl: out.task.targetUrl, instructions: out.task.instructions, proofRequirements: proofRequirementsText(out.task.proofType), startedAt: out.start.startedAt,
    earliestSubmitAt: new Date(out.start.startedAt.getTime() + env.TASK_MIN_SECONDS * 1000), expiresAt: new Date(out.start.startedAt.getTime() + env.TASK_START_WINDOW_MINUTES * 60_000) }, "Task started.");
});

// ------------------------------------------------------------------ submit proof
const submitSchema = z.object({
  proofText: z.string().trim().max(2000).optional(),
  proofUrl: z.string().trim().url().max(500).optional(),
  proofFileKey: z.string().trim().regex(/^[a-f0-9]{32}\.(png|jpg|webp)$/, "Invalid file key.").optional(),
}).refine(v => !!(v.proofText || v.proofUrl || v.proofFileKey), { message: "Provide at least one proof type." });

tasksRouter.post("/:taskId/submit", ...earnerActive, async (req, res) => {
  const body = submitSchema.parse(req.body);
  const userId = req.authUser!.id;
  const preview = await prisma.task.findUnique({ where: { id: req.params.taskId }, select: { id: true, platform: true } });
  if (!preview) return failure(res, "This task is not currently available.", 404, "TASK_UNAVAILABLE");
  if (env.REQUIRE_VERIFIED_SOCIAL_ACCOUNT && !(await hasVerifiedSocialAccount(userId, preview.platform))) {
    return failure(res, `Add and verify a ${preview.platform} account before submitting ${preview.platform} tasks.`, 403, "VERIFIED_ACCOUNT_REQUIRED");
  }

  const submission = await prisma.$transaction(async tx => {
    // Lock the task row so concurrent submissions cannot both take the last spot.
    await tx.$queryRaw`SELECT id FROM "Task" WHERE id = ${preview.id} FOR UPDATE`;
    const task = await tx.task.findFirst({ where: { id: preview.id, ...openTasks() } });
    if (!task) throw fail("This task is not currently available.", 404);

    const taken = await tx.taskSubmission.count({ where: { taskId: task.id, status: { in: SLOT_STATUSES } } });
    if (taken >= task.requiredQuantity) throw fail("This task has no spots left.", 409);

    const mine = await tx.taskSubmission.findMany({ where: { taskId: task.id, userId }, select: { status: true, blocksResubmission: true } });
    if (mine.some(s => SLOT_STATUSES.includes(s.status as any))) throw fail("You already submitted this task or it was approved.", 409);
    if (mine.some(s => s.blocksResubmission)) throw fail("A reviewer closed this task for you. You cannot try it again.", 409);
    if (attemptsLeft(getSetting("MAX_SUBMISSION_ATTEMPTS"), mine.filter(s => ATTEMPT_STATUSES.includes(s.status as any)).length) <= 0) throw fail("You have used all your attempts for this task.", 409);

    // Workflow: the earner must have pressed Start, and waited a little, but not too long.
    const start = await tx.taskStart.findUnique({ where: { taskId_userId: { taskId: task.id, userId } } });
    if (!start || start.status !== "STARTED") throw fail("Start the task first, then submit your proof.", 409);
    const timing = checkStartTiming(start.startedAt, new Date(), env.TASK_MIN_SECONDS, env.TASK_START_WINDOW_MINUTES);
    if (!timing.ok) throw fail(timing.error, 409);

    // Proof must match what this task asks for.
    const problem = validateProof(task.proofType, body);
    if (problem) throw fail(problem, 422);
    let proofUrl: string | null = null;
    if (body.proofUrl) {
      proofUrl = normalizeProofUrl(body.proofUrl);
      if (!proofUrl || !urlMatchesPlatform(task.platform, proofUrl)) throw fail(`The proof link must be a secure (https) link on ${task.platform === "MUSIC" || task.platform === "OTHER" ? "the relevant site" : task.platform}.`, 422);
    }
    let proofFileHash: string | null = null;
    if (body.proofFileKey) {
      // Serialize attachment against cleanup. Cleanup takes this same row lock before setting deletingAt.
      // If attachment wins, its PENDING submission is visible before cleanup can claim the asset.
      // If cleanup wins, deletingAt is visible here and the earner must upload again.
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "UploadedFile" WHERE "key" = ${body.proofFileKey} FOR UPDATE`;
      const file = await tx.uploadedFile.findUnique({ where: { key: body.proofFileKey } });
      if (!file || file.userId !== userId || !uploadPurposeMatches(file.purpose, "PROOF")) throw fail("That screenshot was not found. Upload it again.", 422); // other people's files look the same as missing ones
      if (!isUploadUsable(file, Date.now(), env.PROOF_ORPHAN_HOURS * 3_600_000)) throw fail("That screenshot has expired. Upload it again.", 422); // unattached uploads are deleted after PROOF_ORPHAN_HOURS
      proofFileHash = file.sha256;
    }
    const proofUsername = proofUsernameOf(task.proofType, body);

    // The same screenshot (even re-saved under another name), link or username cannot be used by anyone else for this task.
    const reuse: Prisma.TaskSubmissionWhereInput[] = [
      ...(proofUrl ? [{ proofUrl }] : []), ...(proofFileHash ? [{ proofFileHash }] : []), ...(body.proofFileKey ? [{ proofFileKey: body.proofFileKey }] : []), ...(proofUsername ? [{ proofUsername }] : []),
    ];
    if (reuse.length) {
      const dup = await tx.taskSubmission.findFirst({ where: { taskId: task.id, status: { in: SLOT_STATUSES }, OR: reuse } });
      if (dup) throw fail("This proof has already been submitted for this task.", 409);
    }

    const created = await tx.taskSubmission.create({ data: { taskId: task.id, userId, proofText: body.proofText, proofUrl, proofFileKey: body.proofFileKey, proofFileHash, proofUsername, startedAt: start.startedAt, submittedIp: req.ip ?? null, rewardKobo: task.rewardKobo }, select: earnerSubmissionFields });
    await tx.taskStart.update({ where: { id: start.id }, data: { status: "SUBMITTED" } }); // each attempt needs its own Start
    await tx.task.update({ where: { id: task.id }, data: { takenCount: taken + 1 } });   // also re-syncs the counter from the real count
    await notify(tx, { userId, category: "TASK", title: "Task proof submitted", message: `Your submission for “${task.title}” is awaiting review.` });
    return created;
  });
  await audit({ actorId: userId, action: "TASK_SUBMITTED", entityType: "TaskSubmission", entityId: submission.id, ipAddress: req.ip });
  await scanSubmissionSafely(submission.id); // fraud checks run after the submission is saved and never block it
  return success(res, submission, "Task proof submitted for review.", 201);
});
