import { MAX_DB_KOBO } from "./pure";

/** Pure campaign rules (no database access) so they can be tested on their own. */

export type CampaignAction = "PAUSE" | "RESUME" | "CANCEL" | "STOP";
export type CampaignStatusName = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "ACTIVE" | "PAUSED" | "COMPLETED" | "STOPPED" | "REJECTED" | "CANCELLED";

export const ACTION_FROM: Record<CampaignAction, CampaignStatusName[]> = {
  PAUSE: ["ACTIVE", "APPROVED"],
  RESUME: ["PAUSED"],
  CANCEL: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "ACTIVE", "PAUSED"],
  STOP: ["ACTIVE", "PAUSED"],
};
export const ACTION_TO: Record<CampaignAction, CampaignStatusName> = { PAUSE: "PAUSED", RESUME: "ACTIVE", CANCEL: "CANCELLED", STOP: "STOPPED" };
export const FINAL_STATUSES: CampaignStatusName[] = ["COMPLETED", "STOPPED", "REJECTED", "CANCELLED"];
export const INCREASABLE_STATUSES: CampaignStatusName[] = ["PENDING_APPROVAL", "APPROVED", "ACTIVE", "PAUSED"];

type Delivery = { status: string; completedCount: number; spentKobo: number };

/** Returns null if the action is allowed, otherwise a message for the advertiser. */
export function checkAction(action: CampaignAction, c: Delivery, pendingSubmissions = 0): string | null {
  if (!ACTION_FROM[action].includes(c.status as CampaignStatusName)) return `You cannot ${action.toLowerCase()} a campaign that is ${c.status.toLowerCase().replace(/_/g, " ")}.`;
  const delivered = c.completedCount > 0 || c.spentKobo > 0;
  if (action === "CANCEL" && delivered) return "This campaign has already received engagements, so it cannot be cancelled. Use stop to end it early; unspent funds are returned.";
  if (action === "CANCEL" && pendingSubmissions > 0) return "Some earner submissions are still waiting for review, so this campaign cannot be cancelled. Use stop to end it; the funds for submissions under review are returned once they are decided.";
  return null;
}

/**
 * Unspent funds that can go back to the advertiser right now. Money for submissions still under
 * review (one engagement price each) stays held until each is decided.
 */
export function refundableUnspentKobo(c: { fundedKobo: number; spentKobo: number; refundedKobo: number; unitPriceKobo: number }, pendingSubmissions: number): number {
  return Math.max(0, c.fundedKobo - c.spentKobo - c.refundedKobo - Math.max(0, pendingSubmissions) * c.unitPriceKobo);
}

/** Amount that must be re-reserved from the advertiser wallet before a paused campaign resumes. */
export function campaignResumeTopUpKobo(c: { fundedKobo: number; spentKobo: number; refundedKobo: number; quantity: number; completedCount: number; unitPriceKobo: number }): number {
  const heldKobo = Math.max(0, c.fundedKobo - c.spentKobo - c.refundedKobo);
  const requiredKobo = Math.max(0, c.quantity - c.completedCount) * c.unitPriceKobo;
  return Math.max(0, requiredKobo - heldKobo);
}

export function checkIncrease(c: { status: string; quantity: number; budgetKobo: number }, additionalQuantity: number, maxQuantity: number, unitPriceKobo: number): { error: string } | { costKobo: number; newQuantity: number } {
  if (!INCREASABLE_STATUSES.includes(c.status as CampaignStatusName)) return { error: `The quantity of a ${c.status.toLowerCase().replace(/_/g, " ")} campaign cannot be increased.` };
  if (!Number.isSafeInteger(additionalQuantity) || additionalQuantity < 1) return { error: "Additional quantity must be a whole number of at least 1." };
  const newQuantity = c.quantity + additionalQuantity;
  if (newQuantity > maxQuantity) return { error: `The total quantity cannot exceed ${maxQuantity.toLocaleString("en-NG")}.` };
  const costKobo = additionalQuantity * unitPriceKobo;
  if (!Number.isSafeInteger(costKobo) || costKobo <= 0 || c.budgetKobo + costKobo > MAX_DB_KOBO) return { error: "The new campaign total is out of range. Reduce the additional quantity." };
  return { costKobo, newQuantity };
}

export type RefundEligibility = {
  eligible: boolean;
  reason: string | null;
  maxRefundKobo: number;
  windowEndsAt: string | null;
};

/**
 * Legacy refund-request view retained for historical records. Under the current owner-approved
 * policy only unspent funds are returned automatically to the wallet; delivered spend is never
 * eligible for a refund request.
 */
export function refundEligibility(c: { status: string; spentKobo: number; spentRefundedKobo: number; finishedAt: Date | null }, _now: Date, _windowDays: number, _hasPendingRequest: boolean): RefundEligibility {
  const maxRefundKobo = 0;
  return {
    eligible: false,
    reason: "Boostora automatically returns unspent campaign funds to your wallet when you pause, stop or cancel a campaign. Funds already spent on completed engagements are not refundable under the current policy.",
    maxRefundKobo,
    windowEndsAt: null,
  };
}

/** Expenditure for one campaign: held = paid in and neither spent nor returned. */
export function campaignExpenditure(c: { fundedKobo: number; spentKobo: number; refundedKobo: number; spentRefundedKobo: number }) {
  return {
    fundedKobo: c.fundedKobo,
    spentKobo: c.spentKobo,
    returnedKobo: c.refundedKobo + c.spentRefundedKobo,
    heldKobo: Math.max(0, c.fundedKobo - c.spentKobo - c.refundedKobo),
    netSpendKobo: Math.max(0, c.spentKobo - c.spentRefundedKobo),
  };
}
