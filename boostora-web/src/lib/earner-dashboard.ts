/**
 * Pure helpers for the Earner home screen (no React, no network), so they can be tested on their own.
 * They only arrange data the API already returned. Nothing here calculates a balance or creates a record.
 */
import type { HistoryItem, WalletTransaction } from "./earner-api";
import { txLabel } from "./format";

/** "Good morning, Ada." / "Good afternoon." when there is no usable name. */
export function greetingFor(hour: number, firstName?: string | null): string {
  const part = hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const name = firstName?.trim();
  return name ? `${part}, ${name}.` : `${part}.`;
}

export type WithdrawAvailability = { available: true } | { available: false; reason: string };
/**
 * Whether to present Withdraw as ready to use. This only decides how the shortcut looks;
 * the withdrawal screen and the API enforce the real rules. Unknown values never block (the API decides).
 */
export function withdrawAvailability(i: { status?: string; availableKobo?: number; minKobo?: number }): WithdrawAvailability {
  if (i.status === "RESTRICTED") return { available: false, reason: "Account under review" };
  if (i.availableKobo !== undefined && i.minKobo !== undefined && i.availableKobo < i.minKobo) return { available: false, reason: "Below the minimum" };
  return { available: true };
}

export type ActivityItem = {
  kind: "approved" | "rejected" | "submitted" | "wallet";
  id: string; at: string; title: string; detail?: string;
  /** Real amount in kobo from the API, shown with a sign. Omitted when the event has no amount. */
  amountKobo?: number; credit?: boolean; status?: string; href: string;
};

/**
 * One short feed from existing records: the person's submissions (submitted, approved with the reward credited, rejected)
 * and their wallet transactions other than task rewards (task rewards are already shown by the approved submission).
 * It is a view over existing data, not a second ledger.
 */
export function buildActivity(transactions: WalletTransaction[], submissions: HistoryItem[], limit = 6): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const s of submissions) {
    const base = { id: `s-${s.id}`, detail: s.task.title, href: "/earner/tasks/history" };
    if (s.status === "APPROVED") items.push({ ...base, kind: "approved", at: s.reviewedAt ?? s.updatedAt, title: "Task approved, reward credited", amountKobo: s.rewardKobo, credit: true });
    else if (s.status === "REJECTED") items.push({ ...base, kind: "rejected", at: s.reviewedAt ?? s.updatedAt, title: "Submission rejected" });
    else if (s.status === "PENDING") items.push({ ...base, kind: "submitted", at: s.createdAt, title: "Submitted for review" });
  }
  for (const t of transactions) {
    if (t.type === "TASK_REWARD") continue;
    items.push({ kind: "wallet", id: `t-${t.id}`, at: t.createdAt, title: txLabel(t.type), detail: t.description, amountKobo: Math.abs(t.amountKobo), credit: t.type !== "WITHDRAWAL" && t.type !== "CAMPAIGN_DEBIT" && t.amountKobo >= 0, status: t.status !== "COMPLETED" ? t.status : undefined, href: "/earner/wallet" });
  }
  return items.filter(i => !Number.isNaN(Date.parse(i.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}
