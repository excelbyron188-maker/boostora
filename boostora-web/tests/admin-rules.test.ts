import { describe, expect, it } from "vitest";
import { campaignAdminActions, inputToSetting, reasonOk, settingToInput, userActions, withdrawalActions } from "../src/lib/admin-rules";

describe("withdrawalActions mirrors the server's single-admin review flow", () => {
  it("pending withdrawals can be approved or rejected by one admin", () => expect(withdrawalActions("PENDING").map(a => a.action)).toEqual(["APPROVE", "REJECT"]));
  it("approved withdrawals can be rejected while payout is a separate action", () => expect(withdrawalActions("APPROVED").map(a => a.action)).toEqual(["REJECT"]));
  it("processing and finished withdrawals have no review actions", () => {
    for (const status of ["PROCESSING", "PAID", "REJECTED", "FAILED"]) expect(withdrawalActions(status)).toEqual([]);
  });
  it("rejection requires a note", () => {
    expect(withdrawalActions("PENDING").find(a => a.action === "REJECT")?.needsNote).toBe(true);
    expect(withdrawalActions("PENDING").find(a => a.action === "APPROVE")?.needsNote).toBe(false);
  });
});

describe("userActions", () => {
  it("active accounts can be deactivated, suspended or banned, with a reason", () => {
    const a = userActions("ACTIVE", "EARNER");
    expect(a.map(x => x.action)).toEqual(["DEACTIVATE", "SUSPEND", "BAN"]);
    expect(a.every(x => x.needsReason)).toBe(true);
  });
  it("a banned account can only be reinstated", () => expect(userActions("BANNED", "ADVERTISER").map(a => a.action)).toEqual(["REINSTATE"]));
  it("an account waiting for verification can be activated or banned", () => expect(userActions("PENDING_VERIFICATION", "EARNER").map(a => a.action)).toEqual(["ACTIVATE", "BAN"]));
  it("a restricted account cannot be activated from here", () => expect(userActions("RESTRICTED", "EARNER").map(a => a.action)).not.toContain("ACTIVATE"));
  it("administrators cannot be changed", () => expect(userActions("ACTIVE", "ADMIN")).toEqual([]));
  it("activating needs no reason", () => expect(userActions("SUSPENDED", "EARNER").find(a => a.action === "ACTIVATE")?.needsReason).toBe(false));
});

describe("campaignAdminActions", () => {
  it("active can pause or stop", () => expect(campaignAdminActions("ACTIVE").map(a => a.action)).toEqual(["PAUSE", "STOP"]));
  it("paused can resume or stop", () => expect(campaignAdminActions("PAUSED").map(a => a.action)).toEqual(["RESUME", "STOP"]));
  it("other statuses have none", () => { for (const s of ["PENDING_APPROVAL", "COMPLETED", "REJECTED", "STOPPED"]) expect(campaignAdminActions(s)).toEqual([]); });
});

describe("settings conversion keeps whole numbers", () => {
  it("kobo shows as naira", () => { expect(settingToInput("kobo", 500000)).toBe("5000"); expect(settingToInput("kobo", 50050)).toBe("500.50"); });
  it("basis points show as percent", () => { expect(settingToInput("bps", 1000)).toBe("10"); expect(settingToInput("bps", 250)).toBe("2.50"); });
  it("typed values convert back without float maths", () => {
    expect(inputToSetting("kobo", "5,000")).toBe(500000); expect(inputToSetting("kobo", "₦500.5")).toBe(50050);
    expect(inputToSetting("bps", "2.5%")).toBe(250); expect(inputToSetting("bps", "10")).toBe(1000);
    expect(inputToSetting("days", "14")).toBe(14); expect(inputToSetting("hours", "48")).toBe(48); expect(inputToSetting("count", "3")).toBe(3);
  });
  it("rejects bad input", () => { expect(inputToSetting("kobo", "abc")).toBeNull(); expect(inputToSetting("kobo", "1.234")).toBeNull(); expect(inputToSetting("days", "1.5")).toBeNull(); expect(inputToSetting("hours", "2.5")).toBeNull(); expect(inputToSetting("count", "-1")).toBeNull(); });
  it("round trips", () => { for (const v of [0, 1, 99, 100, 123456]) expect(inputToSetting("kobo", settingToInput("kobo", v))).toBe(v); });
});

describe("reasonOk", () => { it("needs the minimum length after trimming", () => { expect(reasonOk("  hi  ")).toBe(false); expect(reasonOk("not good")).toBe(true); expect(reasonOk("ab", 0)).toBe(true); }); });
