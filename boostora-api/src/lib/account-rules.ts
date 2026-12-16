/** Pure rules for admin account-status changes and platform settings (no database), so they can be tested alone. */

export const STATUS_ACTIONS = ["ACTIVATE", "DEACTIVATE", "SUSPEND", "BAN", "REINSTATE"] as const;
export type StatusAction = typeof STATUS_ACTIONS[number];
export type AccountStatusName = "ACTIVE" | "PENDING_VERIFICATION" | "RESTRICTED" | "SUSPENDED" | "BANNED" | "DEACTIVATED";

const FROM: Record<StatusAction, { from: AccountStatusName[]; to: AccountStatusName; reasonRequired: boolean }> = {
  // ACTIVATE also counts as manual verification of a PENDING_VERIFICATION account (email delivery is not connected yet).
  ACTIVATE:   { from: ["PENDING_VERIFICATION", "DEACTIVATED", "SUSPENDED"], to: "ACTIVE", reasonRequired: false },
  DEACTIVATE: { from: ["ACTIVE", "RESTRICTED"], to: "DEACTIVATED", reasonRequired: true },
  SUSPEND:    { from: ["ACTIVE", "RESTRICTED"], to: "SUSPENDED", reasonRequired: true },
  BAN:        { from: ["ACTIVE", "RESTRICTED", "SUSPENDED", "DEACTIVATED", "PENDING_VERIFICATION"], to: "BANNED", reasonRequired: true },
  REINSTATE:  { from: ["BANNED"], to: "ACTIVE", reasonRequired: true }, // the only way back from a ban
};

export function accountStatusChange(i: { actorId: string; targetId: string; targetType: string; status: string; action: StatusAction; reason?: string }):
  { ok: true; from: AccountStatusName; to: AccountStatusName } | { ok: false; error: string } {
  if (i.actorId === i.targetId) return { ok: false, error: "You cannot change your own account status." };
  if (i.targetType === "ADMIN") return { ok: false, error: "Administrator accounts cannot be changed here." };
  const rule = FROM[i.action];
  if (!rule) return { ok: false, error: "Unknown action." };
  if (i.status === "RESTRICTED" && i.action === "ACTIVATE") return { ok: false, error: "This account is restricted. Lift the restriction from the fraud review tools instead." };
  if (!(rule.from as string[]).includes(i.status)) return { ok: false, error: `This account is ${i.status}, so ${i.action} is not allowed.` };
  if (rule.reasonRequired && !(i.reason && i.reason.trim().length >= 5)) return { ok: false, error: "A reason of at least 5 characters is required." };
  return { ok: true, from: i.status as AccountStatusName, to: rule.to };
}

/** What the earner or advertiser is told. */
export function statusChangeMessage(action: StatusAction): { title: string; message: string } {
  switch (action) {
    case "ACTIVATE": return { title: "Your account is active", message: "Your account is active. You can sign in and use Boostora." };
    case "DEACTIVATE": return { title: "Your account was deactivated", message: "Your account has been deactivated. Please contact support if you think this is a mistake." };
    case "SUSPEND": return { title: "Your account was suspended", message: "Your account has been suspended. Please contact support." };
    case "BAN": return { title: "Your account was closed", message: "Your account has been closed for breaking the platform rules." };
    default: return { title: "Your account was reinstated", message: "Your account has been reinstated. You can sign in again." };
  }
}

export type SettingDef = { key: string; label: string; description: string; unit: "kobo" | "bps" | "days" | "hours" | "count"; min: number; max: number };
export const SETTING_DEFS: SettingDef[] = [
  { key: "MIN_WITHDRAWAL_KOBO", label: "Minimum withdrawal", description: "Smallest amount a user can withdraw.", unit: "kobo", min: 0, max: 100_000_000 },
  { key: "REFERRAL_EARNER_COMMISSION_BPS", label: "Referral commission on earner rewards", description: "Share of an approved task reward paid to the referrer.", unit: "bps", min: 0, max: 5000 },
  { key: "REFERRAL_ADVERTISER_COMMISSION_BPS", label: "Referral commission on delivered advertiser spend", description: "Share of each approved engagement price paid to the referrer.", unit: "bps", min: 0, max: 5000 },
  { key: "REFERRAL_MAX_COMMISSION_PER_DAY_KOBO", label: "Daily referral commission cap", description: "Maximum referral commission generated per referrer per UTC day.", unit: "kobo", min: 0, max: 100_000_000 },
  { key: "ADVERTISER_DEPOSIT_HOLD_DAYS", label: "Advertiser deposit hold", description: "Recent advertiser deposits remain unavailable for withdrawal for this many days.", unit: "days", min: 0, max: 90 },
  { key: "EARNER_FIRST_WITHDRAWAL_REVIEW", label: "First withdrawal review", description: "1 = mark the first withdrawal for admin review; 0 = off. All withdrawals still require the existing admin approval flow.", unit: "count", min: 0, max: 1 },
  { key: "BANK_ACCOUNT_COOLDOWN_HOURS", label: "New bank account cooldown", description: "Hours a bank account must exist before receiving a payout.", unit: "hours", min: 0, max: 720 },
  { key: "PASSWORD_CHANGE_WITHDRAWAL_HOLD_HOURS", label: "Password change withdrawal hold", description: "Hours after a password change or reset before a withdrawal can be requested.", unit: "hours", min: 0, max: 720 },
  { key: "ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO", label: "High-value payout dual-approval threshold", description: "Manual deposits always require two different administrators. Withdrawals at or above this amount must be approved by one administrator and initiated by another; stuck-payout release also requires an independent administrator.", unit: "kobo", min: 0, max: 2_000_000_000 },
  { key: "MANUAL_DEPOSIT_MAX_KOBO", label: "Manual deposit maximum", description: "Hard maximum for one manual deposit request.", unit: "kobo", min: 100, max: 2_000_000_000 },
  { key: "PAYOUT_NOT_FOUND_GRACE_HOURS", label: "Payout not-found grace period", description: "Minimum age before an unresolved payout can be considered for safe admin resolution.", unit: "hours", min: 1, max: 720 },
  { key: "REFUND_WINDOW_DAYS", label: "Refund request window", description: "Days after a campaign finishes in which the advertiser may request a refund.", unit: "days", min: 0, max: 90 },
  { key: "MAX_SUBMISSION_ATTEMPTS", label: "Attempts per task", description: "How many times an earner may try the same task.", unit: "count", min: 1, max: 20 },
];
export const SETTING_KEYS = SETTING_DEFS.map(d => d.key);

/** Returns an error message, or null when the value is an allowed whole number for that setting. */
export function validateSetting(key: string, value: unknown): string | null {
  const def = SETTING_DEFS.find(d => d.key === key);
  if (!def) return `Unknown setting ${key}.`;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return `${def.label} must be a whole number.`;
  if (value < def.min || value > def.max) return `${def.label} must be between ${def.min} and ${def.max}.`;
  return null;
}

const TITLES = new Set(["MR", "MRS", "MISS", "DR", "CHIEF", "ALHAJI", "ALHAJA"]);
export function normalizeNameTokens(value: string): string[] {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ").trim().split(/\s+/).filter(token => token && !TITLES.has(token));
}
/** At least two of the user's name tokens must occur in the bank account name (one if only one exists). */
export function bankNameMatchesUser(accountName: string, firstName: string, lastName: string): boolean {
  const userTokens = [...new Set([...normalizeNameTokens(firstName), ...normalizeNameTokens(lastName)])];
  const bankTokens = new Set(normalizeNameTokens(accountName));
  if (!userTokens.length || !bankTokens.size) return false;
  const required = Math.min(2, userTokens.length);
  return userTokens.filter(token => bankTokens.has(token)).length >= required;
}

export function advertiserWithdrawableKobo(availableBalanceKobo: number, recentDepositKobo: number): { withdrawableKobo: number; heldKobo: number } {
  if (!Number.isSafeInteger(availableBalanceKobo) || !Number.isSafeInteger(recentDepositKobo)) throw new Error("Wallet values must be safe integer kobo.");
  const withdrawableKobo = Math.max(0, availableBalanceKobo - Math.max(0, recentDepositKobo));
  const heldKobo = Math.max(0, Math.min(availableBalanceKobo, recentDepositKobo));
  return { withdrawableKobo, heldKobo };
}

export function pricingMarginKobo(input: { unitPriceKobo: number; earnerRewardKobo: number; earnerCommissionBps: number; advertiserCommissionBps: number }): number {
  const commission = (base: number, bps: number) => Math.floor(base * bps / 10_000);
  return input.unitPriceKobo - input.earnerRewardKobo - commission(input.earnerRewardKobo, input.earnerCommissionBps) - commission(input.unitPriceKobo, input.advertiserCommissionBps);
}
export function validatePricingMargin(input: { unitPriceKobo: number; earnerRewardKobo: number; earnerCommissionBps: number; advertiserCommissionBps: number }): boolean {
  return Number.isSafeInteger(pricingMarginKobo(input)) && pricingMarginKobo(input) >= 0;
}

export function sumRecentDepositKobo(deposits: Array<{ amountKobo: number; createdAt: Date }>, now: Date, holdDays: number): number {
  const cutoff = now.getTime() - holdDays * 86_400_000;
  const total = deposits.reduce((sum, d) => d.createdAt.getTime() >= cutoff ? sum + d.amountKobo : sum, 0);
  if (!Number.isSafeInteger(total)) throw new Error("Recent deposit total exceeds safe integer precision.");
  return total;
}
export function isWithinHold(changedAt: Date | null | undefined, holdHours: number, now: Date): boolean {
  return !!changedAt && changedAt.getTime() + holdHours * 3_600_000 > now.getTime();
}
export function cappedCommissionKobo(calculatedKobo: number, alreadyGeneratedKobo: number, dailyCapKobo: number): number {
  if (![calculatedKobo, alreadyGeneratedKobo, dailyCapKobo].every(Number.isSafeInteger)) throw new Error("Commission values must be safe integer kobo.");
  return Math.max(0, Math.min(calculatedKobo, dailyCapKobo - alreadyGeneratedKobo));
}

export function canDecideManualDeposit(requestedById: string, decidingAdminId: string): boolean { return !!requestedById && !!decidingAdminId && requestedById !== decidingAdminId; }
