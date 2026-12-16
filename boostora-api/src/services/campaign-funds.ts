import { CommissionSource, Prisma } from "@prisma/client";
import { lockUser } from "./financial";
import { notify } from "./notifications";
import { recordCommission } from "./referrals";
import { refundableUnspentKobo } from "../lib/campaign-rules";

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

/**
 * Returns currently unspent campaign funds to the advertiser's internal Boostora wallet.
 * Used on PAUSE, CANCEL, STOP and REJECT. It may run more than once over a campaign's lifetime
 * (pause -> resume -> pause), so each refund is linked to its own CampaignEvent and ledger entry.
 * Funds reserved for submissions still under review remain held until those submissions resolve.
 */
export async function refundUnspent(tx: Prisma.TransactionClient, campaignId: string) {
  const c = await tx.campaign.findUnique({ where: { id: campaignId } });
  if (!c) return 0;
  const pending = await tx.taskSubmission.count({ where: { status: "PENDING", task: { campaignId } } });
  const refundable = refundableUnspentKobo(c, pending);
  if (refundable <= 0) return 0;
  const event = await tx.campaignEvent.create({ data: { campaignId: c.id, type: "UNSPENT_REFUNDED", amountKobo: refundable, note: "Unspent campaign funds returned to the advertiser's Boostora wallet." } });
  await tx.walletTransaction.create({ data: {
    userId: c.advertiserId, type: "REFUND", status: "COMPLETED", amountKobo: refundable,
    reference: `CAMPREFUND-${event.id}`, description: `Unspent campaign funds returned for “${c.title}”`, relatedEntityId: c.id,
  }});
  await tx.campaign.update({ where: { id: c.id }, data: { refundedKobo: c.refundedKobo + refundable } });
  return refundable;
}

/**
 * Called inside the admin's submission-review transaction, after the submission has been moved to
 * APPROVED or REJECTED. If the task belongs to a campaign this keeps the campaign's books right:
 *  - approved: one more completed engagement, one engagement price counted as spent; the campaign
 *    becomes COMPLETED when the last engagement is approved.
 *  - rejected: nothing changes while the campaign is running (the money stays held for the next
 *    earner). If the campaign was already stopped, the money held for this submission goes back to
 *    the advertiser (ledger reference `CAMPSUBREFUND-<submissionId>`, unique, so only once).
 * Tasks that do not belong to a campaign are ignored.
 */
export async function settleCampaignSubmission(tx: Prisma.TransactionClient, submission: { id: string; taskId: string }, approve: boolean) {
  const task = await tx.task.findUnique({ where: { id: submission.taskId }, select: { campaignId: true } });
  if (!task?.campaignId) return;
  const first = await tx.campaign.findUnique({ where: { id: task.campaignId }, select: { advertiserId: true } });
  if (!first) return;
  await lockUser(tx, first.advertiserId); // same lock as stop/cancel, so they cannot interleave
  const c = await tx.campaign.findUniqueOrThrow({ where: { id: task.campaignId } });
  const unit = c.unitPriceKobo;

  if (approve) {
    if (c.spentKobo + unit > c.fundedKobo - c.refundedKobo) throw Object.assign(new Error("This campaign's held funds do not cover another engagement. Please contact the platform owner before approving."), { statusCode: 409 });
    const completed = c.completedCount + 1;
    const done = completed >= c.quantity && (c.status === "ACTIVE" || c.status === "PAUSED");
    await tx.campaign.update({ where: { id: c.id }, data: { completedCount: completed, spentKobo: c.spentKobo + unit, ...(done ? { status: "COMPLETED", finishedAt: new Date() } : {}) } });
    // Advertiser referral commission is earned only after this engagement is approved/delivered.
    await recordCommission(tx, { referredUserId: c.advertiserId, source: CommissionSource.ADVERTISER_SPEND, sourceEntityId: submission.id, baseAmountKobo: unit });
    if (done) {
      await tx.campaignEvent.create({ data: { campaignId: c.id, type: "COMPLETED", note: "All engagements delivered." } });
      await notify(tx, { userId: c.advertiserId, category: "CAMPAIGN", title: "Campaign completed", message: `Your campaign “${c.title}” has delivered all ${c.quantity.toLocaleString("en-NG")} engagements.` });
    }
    return;
  }

  if (c.status === "PAUSED" || c.status === "STOPPED" || c.status === "CANCELLED" || c.status === "REJECTED") {
    const maxBack = c.fundedKobo - c.spentKobo - c.refundedKobo;
    const back = Math.min(unit, Math.max(0, maxBack));
    if (back <= 0) return;
    await tx.walletTransaction.create({ data: { userId: c.advertiserId, type: "REFUND", status: "COMPLETED", amountKobo: back, reference: `CAMPSUBREFUND-${submission.id}`, description: `Funds released for a rejected submission on campaign “${c.title}”`, relatedEntityId: c.id } });
    await tx.campaign.update({ where: { id: c.id }, data: { refundedKobo: c.refundedKobo + back } });
    await tx.campaignEvent.create({ data: { campaignId: c.id, type: "UNSPENT_REFUNDED", amountKobo: back, note: "Funds held for a submission under review were returned after it was rejected." } });
    await notify(tx, { userId: c.advertiserId, category: "WALLET", title: "Funds returned", message: `${money(back)} held for a submission on “${c.title}” was returned to your Boostora wallet.` });
  }
}

/**
 * Legacy request moderation is retained only so administrators can close historical requests.
 * New requests for delivered campaign spend are blocked by the current policy.
 */
export async function resolveRefundRequest(tx: Prisma.TransactionClient, input: { requestId: string; adminId: string; approve: boolean; reviewReason?: string }) {
  if (input.approve) throw Object.assign(new Error("Boostora's current policy returns only unspent campaign funds to the advertiser wallet. Completed engagement spend cannot be refunded."), { statusCode: 409 });
  const req = await tx.refundRequest.findUnique({ where: { id: input.requestId }, include: { campaign: true } });
  if (!req) throw Object.assign(new Error("Refund request not found."), { statusCode: 404 });
  const claimed = await tx.refundRequest.updateMany({ where: { id: req.id, status: "PENDING" }, data: { status: "REJECTED", reviewReason: input.reviewReason ?? "Closed under the current unspent-funds-only policy.", reviewedById: input.adminId, reviewedAt: new Date() } });
  if (claimed.count !== 1) throw Object.assign(new Error("This refund request was already decided."), { statusCode: 409 });
  await tx.campaignEvent.create({ data: { campaignId: req.campaignId, type: "REFUND_REJECTED", actorId: input.adminId, amountKobo: req.amountKobo, note: input.reviewReason ?? "Closed under the current unspent-funds-only policy." } });
  return { approved: false, amountKobo: 0 };
}
