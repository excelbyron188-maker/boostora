import { describe, it, expect } from "vitest";
import { accountStatusChange, statusChangeMessage, validateSetting, SETTING_DEFS, bankNameMatchesUser, advertiserWithdrawableKobo, pricingMarginKobo, validatePricingMargin, sumRecentDepositKobo, isWithinHold, cappedCommissionKobo, canDecideManualDeposit } from "../src/lib/account-rules";

const base = { actorId: "admin1", targetId: "u1", targetType: "EARNER", status: "ACTIVE", reason: "Repeated rule breaking" } as const;
const run = (o: Partial<Parameters<typeof accountStatusChange>[0]>) => accountStatusChange({ ...base, action: "SUSPEND", ...o });

describe("accountStatusChange", () => {
  it("suspends, deactivates and bans an active account when a reason is given", () => {
    expect(run({})).toEqual({ ok: true, from: "ACTIVE", to: "SUSPENDED" });
    expect(run({ action: "DEACTIVATE" })).toEqual({ ok: true, from: "ACTIVE", to: "DEACTIVATED" });
    expect(run({ action: "BAN" })).toEqual({ ok: true, from: "ACTIVE", to: "BANNED" });
  });
  it("needs a reason of at least 5 characters for everything except ACTIVATE", () => {
    expect(run({ reason: undefined }).ok).toBe(false);
    expect(run({ reason: "bad" }).ok).toBe(false);
    expect(run({ action: "ACTIVATE", status: "SUSPENDED", reason: undefined })).toEqual({ ok: true, from: "SUSPENDED", to: "ACTIVE" });
  });
  it("ACTIVATE verifies a pending account, reopens deactivated or suspended ones, but not banned or restricted ones", () => {
    expect(run({ action: "ACTIVATE", status: "PENDING_VERIFICATION", reason: undefined }).ok).toBe(true);
    expect(run({ action: "ACTIVATE", status: "DEACTIVATED", reason: undefined }).ok).toBe(true);
    expect(run({ action: "ACTIVATE", status: "BANNED", reason: undefined }).ok).toBe(false);
    expect(run({ action: "ACTIVATE", status: "RESTRICTED", reason: undefined }).ok).toBe(false);
    expect(run({ action: "ACTIVATE", status: "ACTIVE", reason: undefined }).ok).toBe(false);
  });
  it("only REINSTATE leads out of a ban, and only from a ban", () => {
    expect(run({ action: "REINSTATE", status: "BANNED", reason: "Appeal accepted" })).toEqual({ ok: true, from: "BANNED", to: "ACTIVE" });
    expect(run({ action: "REINSTATE", status: "ACTIVE", reason: "Appeal accepted" }).ok).toBe(false);
    expect(run({ status: "BANNED" }).ok).toBe(false);          // cannot suspend a banned account
    expect(run({ action: "DEACTIVATE", status: "SUSPENDED" }).ok).toBe(false);
  });
  it("can suspend or ban a restricted earner; cannot ban twice", () => {
    expect(run({ status: "RESTRICTED" })).toEqual({ ok: true, from: "RESTRICTED", to: "SUSPENDED" });
    expect(run({ action: "BAN", status: "SUSPENDED" }).ok).toBe(true);
    expect(run({ action: "BAN", status: "BANNED" }).ok).toBe(false);
  });
  it("never changes admins or the admin's own account", () => {
    expect(run({ targetType: "ADMIN" }).ok).toBe(false);
    expect(run({ targetId: "admin1" }).ok).toBe(false);
  });
});

describe("statusChangeMessage", () => {
  it("has a message for every action", () => {
    for (const a of ["ACTIVATE", "DEACTIVATE", "SUSPEND", "BAN", "REINSTATE"] as const) expect(statusChangeMessage(a).message.length).toBeGreaterThan(10);
  });
});

describe("validateSetting", () => {
  it("accepts whole numbers inside the bounds", () => {
    expect(validateSetting("MIN_WITHDRAWAL_KOBO", 500000)).toBeNull();
    expect(validateSetting("REFERRAL_EARNER_COMMISSION_BPS", 0)).toBeNull();
    expect(validateSetting("MAX_SUBMISSION_ATTEMPTS", 5)).toBeNull();
    expect(validateSetting("ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO", 5_000_000)).toBeNull();
    expect(validateSetting("MANUAL_DEPOSIT_MAX_KOBO", 100_000_000)).toBeNull();
  });
  it("rejects unknown keys, fractions, text and out-of-range values", () => {
    expect(validateSetting("NOPE", 1)).not.toBeNull();
    expect(validateSetting("MIN_WITHDRAWAL_KOBO", 100.5)).not.toBeNull();
    expect(validateSetting("MIN_WITHDRAWAL_KOBO", "500" as unknown)).not.toBeNull();
    expect(validateSetting("MIN_WITHDRAWAL_KOBO", -1)).not.toBeNull();
    expect(validateSetting("REFERRAL_EARNER_COMMISSION_BPS", 5001)).not.toBeNull();
    expect(validateSetting("MAX_SUBMISSION_ATTEMPTS", 0)).not.toBeNull();
    expect(validateSetting("REFUND_WINDOW_DAYS", 91)).not.toBeNull();
  });
  it("includes the Phase 3 editable controls", () => { expect(SETTING_DEFS.length).toBeGreaterThanOrEqual(12); expect(SETTING_DEFS.some(s => s.key === "ADVERTISER_DEPOSIT_HOLD_DAYS")).toBe(true); });
});


describe("Phase 3 bank, hold and pricing rules", () => {
  it.each([
    ["MR John O'Neil", "John", "O'Neil", true],
    ["ALHAJA MARY OKAFOR", "Mary", "Okafor", true],
    ["JOSE ADE", "José", "Ade", true],
    ["OKAFOR MARY CHINEDU", "Mary Chinedu", "Okafor", true],
    ["JOHN DOE", "John-Paul", "Doe", true],
    ["JOHN DOE", "John", "Doe-Smith", true],
    ["CHIEF ADE", "Ade", "", true],
    ["ADE", "", "", false],
    ["", "John", "Doe", false],
  ])("matches Nigerian bank-name variants %s", (bank, first, last, expected) => {
    expect(bankNameMatchesUser(bank as string, first as string, last as string)).toBe(expected);
  });
  it("holds recent deposits conservatively without floating-point money", () => {
    expect(advertiserWithdrawableKobo(100_000, 30_000)).toEqual({ withdrawableKobo: 70_000, heldKobo: 30_000 });
    expect(advertiserWithdrawableKobo(20_000, 30_000)).toEqual({ withdrawableKobo: 0, heldKobo: 20_000 });
    expect(advertiserWithdrawableKobo(-500, 30_000)).toEqual({ withdrawableKobo: 0, heldKobo: 0 });
  });
  it("rejects pricing that cannot cover both referral commissions", () => {
    expect(pricingMarginKobo({ unitPriceKobo: 1000, earnerRewardKobo: 700, earnerCommissionBps: 1000, advertiserCommissionBps: 500 })).toBe(180);
    expect(validatePricingMargin({ unitPriceKobo: 1000, earnerRewardKobo: 700, earnerCommissionBps: 1000, advertiserCommissionBps: 500 })).toBe(true);
    expect(validatePricingMargin({ unitPriceKobo: 1000, earnerRewardKobo: 950, earnerCommissionBps: 1000, advertiserCommissionBps: 500 })).toBe(false);
  });
});


describe("hold windows and referral caps", () => {
  const now = new Date("2026-12-15T12:00:00.000Z");
  it("counts only deposits inside the configured hold window", () => {
    expect(sumRecentDepositKobo([
      { amountKobo: 10_000, createdAt: new Date("2026-12-14T00:00:00.000Z") },
      { amountKobo: 20_000, createdAt: new Date("2026-12-01T12:00:00.000Z") },
      { amountKobo: 30_000, createdAt: new Date("2026-11-30T12:00:00.000Z") },
    ], now, 14)).toBe(30_000);
  });
  it("enforces exact bank/password cooldown boundaries", () => {
    const added = new Date("2026-12-13T13:00:00.000Z");
    expect(isWithinHold(added, 48, now)).toBe(true);
    expect(isWithinHold(added, 48, new Date("2026-12-15T13:00:00.000Z"))).toBe(false);
    expect(isWithinHold(new Date("2026-12-15T11:00:00.000Z"), 24, now)).toBe(true);
    expect(isWithinHold(null, 24, now)).toBe(false);
  });
  it("caps referral commission in integer kobo", () => {
    expect(cappedCommissionKobo(2_000_000, 4_000_000, 5_000_000)).toBe(1_000_000);
    expect(cappedCommissionKobo(2_000_000, 5_000_000, 5_000_000)).toBe(0);
  });
});

describe("manual deposit dual control", () => {
  it("requires a different administrator for the decision", () => {
    expect(canDecideManualDeposit("admin-a", "admin-a")).toBe(false);
    expect(canDecideManualDeposit("admin-a", "admin-b")).toBe(true);
    expect(canDecideManualDeposit("", "admin-b")).toBe(false);
  });
});
