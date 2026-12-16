import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { evaluateSubmission, riskLevelOf, riskScoreOf, SEVERITY_POINTS, SubmissionFacts, Thresholds, FlagType, Severity } from "../lib/fraud-rules";

type Db = PrismaClient | Prisma.TransactionClient;
const NOT_CANCELLED = { not: "CANCELLED" as const };
const HOUR = 3_600_000, DAY = 86_400_000;

export const thresholds = (): Thresholds => ({ fastSeconds: env.FRAUD_FAST_SECONDS, velocityPerHour: env.FRAUD_VELOCITY_PER_HOUR, rejections7d: env.FRAUD_REJECTIONS_7D, sharedIpUsers: env.FRAUD_SHARED_IP_USERS });

/** Collects what the rules need to know about one submission. Read-only. */
export async function gatherFacts(submissionId: string, db: Db = prisma, now: Date = new Date()): Promise<SubmissionFacts | null> {
  const s = await db.taskSubmission.findUnique({ where: { id: submissionId }, include: { task: { select: { platform: true } } } });
  if (!s) return null;
  const ids = (rows: { id: string }[]) => rows.map(r => r.id);
  const pick = { select: { id: true }, take: 20 } as const;
  const sameProof: Prisma.TaskSubmissionWhereInput[] = [
    ...(s.proofFileHash ? [{ proofFileHash: s.proofFileHash }] : []),
    ...(s.proofUrl ? [{ proofUrl: s.proofUrl }] : []),
    ...(s.proofUsername ? [{ proofUsername: s.proofUsername }] : []),
  ];
  const [fileOthers, fileSameUser, linkOthers, nameOthers, rejectedSame, accounts, lastHour, rejected7d, reviewed7d, ipUsers] = await Promise.all([
    s.proofFileHash ? db.taskSubmission.findMany({ where: { proofFileHash: s.proofFileHash, userId: { not: s.userId }, status: NOT_CANCELLED }, ...pick }) : [],
    s.proofFileHash ? db.taskSubmission.findMany({ where: { proofFileHash: s.proofFileHash, userId: s.userId, taskId: { not: s.taskId }, status: NOT_CANCELLED }, ...pick }) : [],
    s.proofUrl ? db.taskSubmission.findMany({ where: { proofUrl: s.proofUrl, userId: { not: s.userId }, status: NOT_CANCELLED }, ...pick }) : [],
    s.proofUsername ? db.taskSubmission.findMany({ where: { proofUsername: s.proofUsername, userId: { not: s.userId }, status: NOT_CANCELLED, task: { platform: s.task.platform } }, ...pick }) : [],
    sameProof.length ? db.taskSubmission.findMany({ where: { taskId: s.taskId, userId: s.userId, status: "REJECTED", id: { not: s.id }, OR: sameProof }, ...pick }) : [],
    s.proofUsername ? db.socialAccount.findMany({ where: { userId: s.userId, platform: s.task.platform }, select: { username: true } }) : [],
    db.taskSubmission.count({ where: { userId: s.userId, createdAt: { gte: new Date(now.getTime() - HOUR) } } }),
    db.taskSubmission.count({ where: { userId: s.userId, status: "REJECTED", reviewedAt: { gte: new Date(now.getTime() - 7 * DAY) } } }),
    db.taskSubmission.count({ where: { userId: s.userId, status: { in: ["APPROVED", "REJECTED"] }, reviewedAt: { gte: new Date(now.getTime() - 7 * DAY) } } }),
    s.submittedIp ? db.taskSubmission.findMany({ where: { submittedIp: s.submittedIp, createdAt: { gte: new Date(now.getTime() - DAY) } }, distinct: ["userId"], select: { userId: true } }) : [],
  ]);
  return {
    submissionId: s.id, userId: s.userId, taskId: s.taskId, platform: s.task.platform,
    elapsedSeconds: s.startedAt ? (s.createdAt.getTime() - s.startedAt.getTime()) / 1000 : null,
    sameFileOtherUsers: ids(fileOthers), sameFileOtherTasksSameUser: ids(fileSameUser), sameLinkOtherUsers: ids(linkOthers), sameUsernameOtherUsers: ids(nameOthers),
    previouslyRejectedSameProof: ids(rejectedSame),
    usernameCheck: s.proofUsername ? { hasRegisteredAccounts: accounts.length > 0, matches: accounts.some(a => a.username === s.proofUsername) } : null,
    submissionsLastHour: lastHour, rejections7d: rejected7d, reviewed7d,
    sharedIp: s.submittedIp ? { ip: s.submittedIp, distinctUsers24h: ipUsers.length } : null,
  };
}

/** Recomputes the submission's risk points from its flags. */
export async function refreshRiskScore(db: Db, submissionId: string) {
  const flags = await db.fraudFlag.findMany({ where: { submissionId }, select: { severity: true, status: true } });
  const score = riskScoreOf(flags);
  await db.taskSubmission.update({ where: { id: submissionId }, data: { riskScore: score } });
  return score;
}

/** Runs the rules on a submission and stores any new flags. Running it again never duplicates a flag. Returns how many were created. */
export async function scanSubmission(submissionId: string, now: Date = new Date()): Promise<number> {
  const facts = await gatherFacts(submissionId, prisma, now);
  if (!facts) return 0;
  const candidates = evaluateSubmission(facts, thresholds(), now);
  if (candidates.length === 0) return 0;
  const created = await prisma.fraudFlag.createMany({
    skipDuplicates: true, // dedupeKey is unique
    data: candidates.map(c => ({ userId: facts.userId, submissionId, type: c.type, severity: c.severity, summary: c.summary, evidence: c.evidence as Prisma.InputJsonValue, dedupeKey: c.dedupeKey })),
  });
  await refreshRiskScore(prisma, submissionId);
  return created.count;
}

/** Detection must never block an earner's submission: a failure is logged and the submission stays as it is. */
export async function scanSubmissionSafely(submissionId: string) {
  try { return await scanSubmission(submissionId); }
  catch (e) { console.error("Fraud scan failed for submission", submissionId, e); return 0; }
}

/** Adds one flag (used when a reviewer marks a rejection as suspected fraud). Safe to repeat. */
export async function addFlag(db: Db, input: { userId: string; submissionId: string; type: FlagType; severity: Severity; summary: string; status?: "OPEN" | "CONFIRMED"; resolvedById?: string; evidence?: Record<string, unknown> }) {
  await db.fraudFlag.createMany({ skipDuplicates: true, data: [{
    userId: input.userId, submissionId: input.submissionId, type: input.type, severity: input.severity, summary: input.summary,
    status: input.status ?? "OPEN", resolvedById: input.status === "CONFIRMED" ? input.resolvedById : undefined, resolvedAt: input.status === "CONFIRMED" ? new Date() : undefined,
    evidence: (input.evidence ?? {}) as Prisma.InputJsonValue, dedupeKey: `${input.type}:${input.submissionId}`,
  }]});
  return refreshRiskScore(db, input.submissionId);
}

/** What an admin needs to see about an earner before deciding anything. */
export async function userRiskProfile(userId: string, db: Db = prisma, now: Date = new Date()) {
  const week = new Date(now.getTime() - 7 * DAY);
  const [user, byStatus, rejected7d, reviewed7d, invalidEvidence, flagGroups, restrictions, pendingWithdrawals, sharedIps] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { id: true, username: true, email: true, accountType: true, status: true, createdAt: true } }),
    db.taskSubmission.groupBy({ by: ["status"], where: { userId }, _count: { _all: true } }),
    db.taskSubmission.count({ where: { userId, status: "REJECTED", reviewedAt: { gte: week } } }),
    db.taskSubmission.count({ where: { userId, status: { in: ["APPROVED", "REJECTED"] }, reviewedAt: { gte: week } } }),
    db.taskSubmission.count({ where: { userId, status: "REJECTED", reviewCode: { in: ["INVALID_PROOF", "DUPLICATE_PROOF", "WRONG_ACCOUNT", "FRAUD_SUSPECTED"] } } }),
    db.fraudFlag.groupBy({ by: ["status", "severity"], where: { userId }, _count: { _all: true } }),
    db.accountRestriction.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.withdrawal.count({ where: { userId, status: { in: ["PENDING", "APPROVED", "PROCESSING"] } } }),
    db.taskSubmission.findMany({ where: { userId, submittedIp: { not: null }, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } }, distinct: ["submittedIp"], select: { submittedIp: true } }),
  ]);
  if (!user) return null;
  const counts: Record<string, number> = {};
  for (const g of byStatus) counts[g.status] = g._count._all;
  const flags = { open: 0, confirmed: 0, dismissed: 0, openHigh: 0 };
  let points = 0; // open and confirmed flags count; dismissed ones do not
  for (const g of flagGroups) {
    if (g.status !== "DISMISSED") points += g._count._all * SEVERITY_POINTS[g.severity];
    if (g.status === "OPEN") { flags.open += g._count._all; if (g.severity === "HIGH") flags.openHigh += g._count._all; }
    else if (g.status === "CONFIRMED") flags.confirmed += g._count._all;
    else flags.dismissed += g._count._all;
  }
  // Other earners who used the same IP addresses in the last 30 days.
  const ips = sharedIps.map(r => r.submittedIp!).filter(Boolean);
  const others = ips.length ? await db.taskSubmission.findMany({ where: { submittedIp: { in: ips }, userId: { not: userId }, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } }, distinct: ["userId"], select: { userId: true, user: { select: { username: true, status: true } } }, take: 25 }) : [];
  return {
    user, submissions: counts, last7Days: { rejected: rejected7d, reviewed: reviewed7d, rejectionRatePercent: reviewed7d ? Math.round((rejected7d / reviewed7d) * 100) : null },
    invalidEvidenceRejections: invalidEvidence, flags, riskLevel: riskLevelOf(points),
    restrictionHistory: restrictions, pendingWithdrawals, otherEarnersOnSameIp: others.map(o => ({ userId: o.userId, username: o.user.username, status: o.user.status })),
  };
}
