import { CommissionSource, SubmissionStatus, TaskStatus } from "@prisma/client";
import { getSetting } from "./settings";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { audit } from "./audit";
import { notify } from "./notifications";
import { recordCommission } from "./referrals";
import { settleCampaignSubmission } from "./campaign-funds";
import { releaseSpot } from "./task-spots";
import { purgeProofForSubmissionSafely } from "./proof-cleanup";
import { addFlag } from "./fraud";
import { attemptsLeft } from "../lib/task-rules";
import { flagForRejection, needsAcknowledgement, validateReviewInput } from "../lib/fraud-rules";

const fail = (message: string, statusCode: number, errorCode?: string) => Object.assign(new Error(message), { statusCode, errorCode });

export type ReviewInput = {
  submissionId: string; adminId: string; decision: "APPROVE" | "REJECT";
  reason?: string; reasonCode?: string; blockResubmission?: boolean;
  acknowledgeFlags?: boolean; ip?: string;
};

/**
 * The one place a task submission is approved or rejected (the Stage 7 route and the Stage 14 review queue both use it).
 *  - Only one reviewer can move PENDING to APPROVED/REJECTED; the reward is credited once, in the same transaction (ledger reference TASK-<id>).
 *  - A submission with an unresolved HIGH flag, or from a restricted earner, can only be approved if the reviewer says they saw the warning.
 *  - A submission with a flag confirmed as fraud cannot be approved at all.
 *  - A rejection needs a reason and a reason code; the reviewer can make it final so the earner cannot try the task again.
 *  - A rejection coded FRAUD_SUSPECTED records a confirmed flag for the monitoring screens.
 */
export async function reviewSubmission(i: ReviewInput) {
  const problem = validateReviewInput(i);
  if (problem) throw fail(problem, 422, "INVALID_REVIEW");
  const approve = i.decision === "APPROVE";

  const submission = await prisma.taskSubmission.findUnique({ where: { id: i.submissionId }, include: { task: { select: { title: true, requiredQuantity: true } }, user: { select: { status: true } } } });
  if (!submission) throw fail("Submission not found.", 404, "SUBMISSION_NOT_FOUND");
  if (submission.status !== SubmissionStatus.PENDING) throw fail("This submission has already been reviewed.", 409, "ALREADY_REVIEWED");

  let acknowledged: string[] = [];
  if (approve) {
    const flags = await prisma.fraudFlag.findMany({ where: { submissionId: submission.id, status: { in: ["OPEN", "CONFIRMED"] } }, select: { id: true, status: true, severity: true, summary: true } });
    if (flags.some(f => f.status === "CONFIRMED")) throw fail("A flag on this submission was confirmed as fraud, so it cannot be approved. Reject it, or dismiss the flag first if it was a mistake.", 409, "CONFIRMED_FLAG");
    const openHigh = flags.filter(f => f.status === "OPEN" && f.severity === "HIGH");
    const restricted = submission.user.status === "RESTRICTED";
    if (needsAcknowledgement({ openHighFlags: openHigh.length, userRestricted: restricted }) && !i.acknowledgeFlags) {
      throw fail(restricted && openHigh.length === 0 ? "This earner's account is restricted. Send acknowledgeFlags: true to approve anyway." : `This submission has ${openHigh.length} unresolved high-risk flag(s). Resolve them, or send acknowledgeFlags: true to approve anyway.`, 409, "ACKNOWLEDGEMENT_REQUIRED");
    }
    acknowledged = flags.filter(f => f.status === "OPEN").map(f => f.id);
  }

  const result = await prisma.$transaction(async tx => {
    const claimed = await tx.taskSubmission.updateMany({
      where: { id: submission.id, status: SubmissionStatus.PENDING },
      data: { status: approve ? SubmissionStatus.APPROVED : SubmissionStatus.REJECTED, reviewReason: i.reason?.trim() || null, reviewCode: i.reasonCode ?? (approve ? "APPROVED_OK" : null), blocksResubmission: !approve && !!i.blockResubmission, reviewedById: i.adminId, reviewedAt: new Date() },
    });
    if (claimed.count !== 1) throw fail("This submission has already been reviewed.", 409, "ALREADY_REVIEWED");

    let triesLeft = 0;
    if (approve) {
      await tx.walletTransaction.create({ data: { userId: submission.userId, type: "TASK_REWARD", status: "COMPLETED", amountKobo: submission.rewardKobo, reference: `TASK-${submission.id}`, description: "Approved task reward", relatedEntityId: submission.id } });
      await recordCommission(tx, { referredUserId: submission.userId, source: CommissionSource.EARNER_TASK_REWARD, sourceEntityId: submission.id, baseAmountKobo: submission.rewardKobo });
      const approved = await tx.taskSubmission.count({ where: { taskId: submission.taskId, status: SubmissionStatus.APPROVED } });
      if (approved >= submission.task.requiredQuantity) await tx.task.updateMany({ where: { id: submission.taskId, status: TaskStatus.AVAILABLE }, data: { status: TaskStatus.COMPLETED } });
    } else {
      await releaseSpot(tx, submission.taskId); // a rejected submission gives its spot back
      const used = await tx.taskSubmission.count({ where: { taskId: submission.taskId, userId: submission.userId, status: { in: [SubmissionStatus.PENDING, SubmissionStatus.APPROVED, SubmissionStatus.REJECTED] } } });
      triesLeft = i.blockResubmission ? 0 : attemptsLeft(getSetting("MAX_SUBMISSION_ATTEMPTS"), used);
      const flag = flagForRejection(i.reasonCode);
      if (flag) await addFlag(tx, { userId: submission.userId, submissionId: submission.id, ...flag, status: "CONFIRMED", resolvedById: i.adminId });
    }
    await settleCampaignSubmission(tx, { id: submission.id, taskId: submission.taskId }, approve); // advertiser campaign books (no-op for tasks without a campaign)
    await notify(tx, {
      userId: submission.userId, category: "TASK",
      title: approve ? "Task approved" : "Task rejected",
      message: approve
        ? `Your task “${submission.task.title}” was approved and its reward has been credited.`
        : `Your task “${submission.task.title}” was rejected. Reason: ${i.reason?.trim()}${triesLeft > 0 ? ` You can try again (${triesLeft} attempt${triesLeft === 1 ? "" : "s"} left).` : " You cannot try this task again."}`,
    });
    return tx.taskSubmission.findUniqueOrThrow({ where: { id: submission.id } });
  });

  await audit({ actorId: i.adminId, action: `SUBMISSION_${i.decision}`, entityType: "TaskSubmission", entityId: submission.id, ipAddress: i.ip,
    details: { reason: i.reason, reasonCode: i.reasonCode, blockResubmission: !!i.blockResubmission, ...(acknowledged.length ? { acknowledgedFlagIds: acknowledged } : {}) } });
  await purgeProofForSubmissionSafely(submission.id); // the decision is saved; the screenshot is no longer needed, so free its storage (never fails the review)
  return result;
}
