import { CampaignStatus, Prisma } from "@prisma/client";
import { ACTION_TO, CampaignAction, campaignResumeTopUpKobo, checkAction, FINAL_STATUSES } from "../lib/campaign-rules";
import { refundUnspent } from "./campaign-funds";
import { getFinancialPosition, makeReference } from "./financial";
import { notify } from "./notifications";

const money = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const PAST: Record<CampaignAction, string> = { PAUSE: "paused", RESUME: "resumed", CANCEL: "cancelled", STOP: "stopped" };
const EVENT_FOR = { PAUSE: "PAUSED", RESUME: "RESUMED", CANCEL: "CANCELLED", STOP: "STOPPED" } as const;

/**
 * The one place where a campaign is paused, resumed, cancelled or stopped, for both the advertiser
 * and the admin. Call inside a transaction that already holds lockUser(advertiserId).
 * It keeps the earner-facing task in step: paused campaign → paused task, resumed → available,
 * cancelled/stopped → archived. Pause/cancel/stop return unspent funds; resume re-reserves funds.
 */
export async function applyCampaignAction(tx: Prisma.TransactionClient, input: { campaignId: string; advertiserId?: string; action: CampaignAction; actorId: string; byAdmin: boolean; reason?: string }) {
  const c = await tx.campaign.findFirst({ where: { id: input.campaignId, ...(input.advertiserId ? { advertiserId: input.advertiserId } : {}) } });
  if (!c) throw fail("Campaign not found.", 404);
  const pending = await tx.taskSubmission.count({ where: { status: "PENDING", task: { campaignId: c.id } } });
  const problem = checkAction(input.action, c, pending);
  if (problem) throw fail(problem, 409);

  const target = ACTION_TO[input.action] as CampaignStatus;
  const claimed = await tx.campaign.updateMany({ where: { id: c.id, status: c.status }, data: { status: target, ...(FINAL_STATUSES.includes(target) ? { finishedAt: new Date() } : {}) } });
  if (claimed.count !== 1) throw fail("This campaign was just updated. Refresh and try again.", 409);

  if (input.action === "PAUSE") await tx.task.updateMany({ where: { campaignId: c.id, status: "AVAILABLE" }, data: { status: "PAUSED" } });
  if (input.action === "RESUME") await tx.task.updateMany({ where: { campaignId: c.id, status: "PAUSED" }, data: { status: "AVAILABLE" } });
  if (input.action === "CANCEL" || input.action === "STOP") await tx.task.updateMany({ where: { campaignId: c.id, status: { in: ["AVAILABLE", "PAUSED"] } }, data: { status: "ARCHIVED" } });

  let refundedKobo = 0;
  let toppedUpKobo = 0;
  if (input.action === "PAUSE" || input.action === "CANCEL" || input.action === "STOP") {
    refundedKobo = await refundUnspent(tx, c.id);
  }
  if (input.action === "RESUME") {
    // Funds returned during pause are no longer held by this campaign. Re-reserve the amount
    // needed for all unfinished engagements (including submissions still awaiting review).
    toppedUpKobo = campaignResumeTopUpKobo(c);
    if (toppedUpKobo > 0) {
      const position = await getFinancialPosition(c.advertiserId, tx);
      if (toppedUpKobo > position.availableBalanceKobo) {
        throw fail(`This campaign needs ${money(toppedUpKobo)} to resume, but your available wallet balance is ${money(Math.max(0, position.availableBalanceKobo))}. Add funds to your wallet and try again.`, 402);
      }
      await tx.walletTransaction.create({ data: { userId: c.advertiserId, type: "CAMPAIGN_DEBIT", status: "COMPLETED", amountKobo: toppedUpKobo, reference: makeReference("CAMPRESUME"), description: `Funds re-reserved to resume campaign “${c.title}”`, relatedEntityId: c.id } });
      await tx.campaign.update({ where: { id: c.id }, data: { fundedKobo: c.fundedKobo + toppedUpKobo } });
    }
  }
  const who = input.byAdmin ? "a Boostora administrator" : null;
  await tx.campaignEvent.create({ data: { campaignId: c.id, type: EVENT_FOR[input.action], actorId: input.actorId, amountKobo: refundedKobo || toppedUpKobo || null, note: input.byAdmin ? `By admin${input.reason ? `: ${input.reason}` : ""}` : (toppedUpKobo ? `Re-funded from advertiser wallet: ${toppedUpKobo} kobo.` : null) } });
  await notify(tx, { userId: c.advertiserId, category: "CAMPAIGN", title: `Campaign ${PAST[input.action]}`, message: `Your campaign “${c.title}” was ${PAST[input.action]}${who ? ` by ${who}` : ""}.${input.reason && input.byAdmin ? ` Reason: ${input.reason}` : ""}${refundedKobo ? ` ${money(refundedKobo)} unspent funds were returned to your wallet.` : ""}${toppedUpKobo ? ` ${money(toppedUpKobo)} was re-reserved from your wallet to fund the resumed campaign.` : ""}` });
  return { campaign: await tx.campaign.findUniqueOrThrow({ where: { id: c.id } }), refundedKobo, toppedUpKobo };
}
