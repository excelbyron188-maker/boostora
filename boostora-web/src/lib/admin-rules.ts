/**
 * What the Admin screens offer for each status. These MIRROR the server's rules so the buttons make sense;
 * the API still checks every request and is the only authority (a stale screen gets a clear error, never a wrong change).
 */
export type WithdrawalAction = "APPROVE" | "REJECT" | "LEGACY_MARK_PAID" | "LEGACY_MARK_FAILED";
export type ActionOption<A extends string> = { action: A; label: string; needsNote: boolean; danger?: boolean; confirm?: string };

const W: Record<WithdrawalAction, Omit<ActionOption<WithdrawalAction>, "action">> = {
  APPROVE: { label: "Approve", needsNote: false },
  REJECT: { label: "Reject", needsNote: true, danger: true },
  LEGACY_MARK_PAID: { label: "Confirm legacy paid", needsNote: false },
  LEGACY_MARK_FAILED: { label: "Mark legacy failed", needsNote: true, danger: true },
};
const W_BY_STATUS: Record<string, WithdrawalAction[]> = { PENDING: ["APPROVE", "REJECT"], APPROVED: ["REJECT"] };
export const withdrawalActions = (status: string): ActionOption<WithdrawalAction>[] => (W_BY_STATUS[status] ?? []).map(a => ({ action: a, ...W[a] }));

export type UserAction = "ACTIVATE" | "DEACTIVATE" | "SUSPEND" | "BAN" | "REINSTATE";
const U: Record<UserAction, { label: string; from: string[]; needsReason: boolean; danger?: boolean }> = {
  ACTIVATE: { label: "Activate", from: ["PENDING_VERIFICATION", "DEACTIVATED", "SUSPENDED"], needsReason: false },
  DEACTIVATE: { label: "Deactivate", from: ["ACTIVE", "RESTRICTED"], needsReason: true },
  SUSPEND: { label: "Suspend", from: ["ACTIVE", "RESTRICTED"], needsReason: true, danger: true },
  BAN: { label: "Ban", from: ["ACTIVE", "RESTRICTED", "SUSPENDED", "DEACTIVATED", "PENDING_VERIFICATION"], needsReason: true, danger: true },
  REINSTATE: { label: "Reinstate", from: ["BANNED"], needsReason: true },
};
/** Administrator accounts cannot be changed here, and a restricted account is un-restricted from the fraud tools. */
export function userActions(status: string, accountType: string): (ActionOption<UserAction> & { needsReason: boolean })[] {
  if (accountType === "ADMIN") return [];
  return (Object.keys(U) as UserAction[])
    .filter(a => U[a].from.includes(status) && !(status === "RESTRICTED" && a === "ACTIVATE"))
    .map(a => ({ action: a, label: U[a].label, needsNote: U[a].needsReason, needsReason: U[a].needsReason, danger: U[a].danger }));
}

export type CampaignAdminAction = "PAUSE" | "RESUME" | "STOP";
export const campaignAdminActions = (status: string): { action: CampaignAdminAction; label: string }[] =>
  status === "ACTIVE" ? [{ action: "PAUSE", label: "Pause" }, { action: "STOP", label: "Stop" }]
  : status === "PAUSED" ? [{ action: "RESUME", label: "Resume" }, { action: "STOP", label: "Stop" }] : [];

export const MIN_REASON = 5;
export const reasonOk = (s: string, min = MIN_REASON) => s.trim().length >= min;

/** Settings are stored as whole numbers. Show kobo as naira and basis points as a percentage; turn the typed value back into the stored unit. */
export type SettingUnit = "kobo" | "bps" | "days" | "hours" | "count";
export function settingToInput(unit: SettingUnit, value: number): string {
  if (unit === "kobo") return `${Math.floor(value / 100)}${value % 100 ? "." + String(value % 100).padStart(2, "0") : ""}`;
  if (unit === "bps") return `${Math.floor(value / 100)}${value % 100 ? "." + String(value % 100).padStart(2, "0") : ""}`;
  return String(value);
}
export function inputToSetting(unit: SettingUnit, input: string): number | null {
  const t = input.replace(/[₦,%\s]/g, "");
  if (unit === "days" || unit === "hours" || unit === "count") return /^\d{1,9}$/.test(t) ? Number(t) : null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(t); // kobo: naira with 2 decimals; bps: percent with 2 decimals (1.5% = 150 bps)
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
}
export const settingUnitLabel = (u: SettingUnit) => (u === "kobo" ? "₦" : u === "bps" ? "%" : u === "days" ? "days" : u === "hours" ? "hours" : "count");

export const REVIEW_CODE_LABELS: Record<string, string> = { APPROVED_OK: "Approved", INVALID_PROOF: "Invalid proof", DUPLICATE_PROOF: "Duplicate proof", WRONG_ACCOUNT: "Wrong account", TASK_NOT_COMPLETED: "Task not completed", LOW_QUALITY: "Low quality", FRAUD_SUSPECTED: "Fraud suspected", OTHER: "Other" };
export const riskTone = (level: string | undefined) => (level === "HIGH" ? "error" : level === "MEDIUM" ? "warning" : level === "LOW" ? "info" : "neutral") as "error" | "warning" | "info" | "neutral";

/** Narrows the already-loaded withdrawals of one status. Display only: it changes no amount and no action. */
export function filterWithdrawals<T extends Record<string, any>>(items: T[], query: string): T[] { // eslint-disable-line @typescript-eslint/no-explicit-any
  const q = query.trim().toLowerCase().replace(/^@/, "");
  if (!q) return items;
  return items.filter(w => [w.reference, w.user?.username, w.bankAccount?.accountName, w.bankAccount?.bankName].some(v => typeof v === "string" && v.toLowerCase().includes(q)));
}
