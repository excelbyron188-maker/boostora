/**
 * Display-side helpers for the Advertiser screens. They decide which buttons to offer and check typed input
 * before it is sent. The API remains the authority: it re-checks every rule and its answer is what the person sees.
 */
import type { CampaignAction, CampaignStatus } from "./advertiser-api";

export const STATUS_FILTERS: { label: string; value: string }[] = [
  { label: "All", value: "" },
  { label: "Active", value: "ACTIVE,APPROVED" },
  { label: "In review", value: "PENDING_APPROVAL" },
  { label: "Paused", value: "PAUSED" },
  { label: "Drafts", value: "DRAFT" },
  { label: "Finished", value: "COMPLETED,STOPPED" },
  { label: "Rejected", value: "REJECTED,CANCELLED" },
];

/** Which status actions to show for a campaign. Mirrors the API's rules; the API still refuses anything not allowed. */
export function availableActions(c: { status: CampaignStatus; completedCount: number; spentKobo: number }): CampaignAction[] {
  const out: CampaignAction[] = [];
  const delivered = c.completedCount > 0 || c.spentKobo > 0;
  if (c.status === "ACTIVE" || c.status === "APPROVED") out.push("PAUSE");
  if (c.status === "PAUSED") out.push("RESUME");
  if (c.status === "ACTIVE" || c.status === "PAUSED") out.push("STOP");
  if (["DRAFT", "PENDING_APPROVAL", "APPROVED", "ACTIVE", "PAUSED"].includes(c.status) && !delivered && c.status !== "DRAFT") out.push("CANCEL");
  return out;
}
export const canIncrease = (status: CampaignStatus) => ["PENDING_APPROVAL", "APPROVED", "ACTIVE", "PAUSED"].includes(status);

export const ACTION_COPY: Record<CampaignAction, { label: string; title: string; description: string; confirm: string; danger: boolean }> = {
  PAUSE: { label: "Pause", title: "Pause this campaign?", description: "Earners will not be able to start new tasks. Unspent campaign funds will be returned to your Boostora wallet. If you resume later, the required campaign funds will be reserved from your wallet again.", confirm: "Pause and return unspent funds", danger: false },
  RESUME: { label: "Resume", title: "Resume this campaign?", description: "The funds needed for the remaining engagements will be reserved from your available wallet balance before the campaign becomes available to earners again.", confirm: "Resume and fund campaign", danger: false },
  STOP: { label: "Stop", title: "Stop this campaign early?", description: "This ends the campaign for good. Unspent money is returned to your Boostora wallet; money reserved for submissions still under review is returned if those submissions are rejected.", confirm: "Stop campaign", danger: true },
  CANCEL: { label: "Cancel", title: "Cancel this campaign?", description: "This cannot be undone. All unspent held funds are returned to your Boostora wallet.", confirm: "Cancel campaign", danger: true },
};

export const EVENT_LABELS: Record<string, string> = {
  CREATED: "Created", UNSPENT_REFUNDED: "Unspent funds returned", DRAFT_SAVED: "Draft saved", SUBMITTED: "Submitted for approval", APPROVED: "Approved", REJECTED: "Rejected", PAUSED: "Paused", RESUMED: "Resumed", STOPPED: "Stopped", CANCELLED: "Cancelled",
  COMPLETED: "Completed", QUANTITY_INCREASED: "Quantity increased", REFUND_REQUESTED: "Refund requested", REFUND_REQUEST_CANCELLED: "Refund request withdrawn", REFUND_APPROVED: "Refund approved", REFUND_REJECTED: "Refund declined",
};
export const eventLabel = (t: string) => EVENT_LABELS[t] ?? t.toLowerCase().replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());

/** Whole number typed by a person ("1,000" or "1000"). Null when it is not a positive whole number within the limits. */
export function parseQuantity(input: string, min = 1, max = 1_000_000): number | null {
  const clean = input.replace(/[,\s]/g, "");
  if (!/^\d{1,9}$/.test(clean)) return null;
  const n = Number(clean);
  return n >= min && n <= max ? n : null;
}

export type CreateForm = { platform: string; engagementType: string; quantity: string; title: string; targetUrl: string };
export type CreateErrors = Partial<Record<keyof CreateForm, string>>;
const HOSTS: Record<string, string[]> = { INSTAGRAM: ["instagram.com"], FACEBOOK: ["facebook.com", "fb.com", "fb.watch"], TIKTOK: ["tiktok.com"], YOUTUBE: ["youtube.com", "youtu.be"], X: ["x.com", "twitter.com"] };

/** Quick checks so obvious mistakes are caught before a request is made. The API runs the real checks. */
export function checkCreateForm(f: CreateForm, limits: { min: number; max: number } | null): CreateErrors {
  const e: CreateErrors = {};
  if (!f.platform) e.platform = "Choose a platform.";
  if (!f.engagementType) e.engagementType = "Choose what you want people to do.";
  const min = limits?.min ?? 1, max = limits?.max ?? 1_000_000;
  if (parseQuantity(f.quantity, min, max) === null) e.quantity = limits ? `Enter a whole number from ${min.toLocaleString("en-NG")} to ${max.toLocaleString("en-NG")}.` : "Enter a whole number.";
  if (f.title.trim().length < 3) e.title = "Give your campaign a name (at least 3 characters).";
  const url = f.targetUrl.trim();
  let host = "";
  try { const u = new URL(url); if (u.protocol !== "https:") throw new Error("not https"); host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, ""); } catch { e.targetUrl = "Enter a secure link starting with https://"; }
  const allowed = HOSTS[f.platform];
  if (!e.targetUrl && allowed && !allowed.some(h => host === h || host.endsWith(`.${h}`))) e.targetUrl = "This link is not on the platform you selected.";
  return e;
}
