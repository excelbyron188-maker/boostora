import { describe, it, expect } from "vitest";
import { calculateCampaignCostKobo, MAX_DB_KOBO } from "../src/lib/pure";
import { campaignExpenditure, campaignResumeTopUpKobo, checkAction, checkIncrease, refundableUnspentKobo, refundEligibility } from "../src/lib/campaign-rules";

const base = { status: "ACTIVE", completedCount: 0, spentKobo: 0 };
const day = 86_400_000;

describe("checkAction", () => {
  it("allows pause from ACTIVE and APPROVED only", () => {
    expect(checkAction("PAUSE", base)).toBeNull();
    expect(checkAction("PAUSE", { ...base, status: "APPROVED" })).toBeNull();
    expect(checkAction("PAUSE", { ...base, status: "PAUSED" })).not.toBeNull();
    expect(checkAction("PAUSE", { ...base, status: "PENDING_APPROVAL" })).not.toBeNull();
  });
  it("resume only from PAUSED", () => {
    expect(checkAction("RESUME", { ...base, status: "PAUSED" })).toBeNull();
    expect(checkAction("RESUME", base)).not.toBeNull();
  });
  it("cancel is blocked once anything has been delivered", () => {
    expect(checkAction("CANCEL", base)).toBeNull();
    expect(checkAction("CANCEL", { ...base, completedCount: 1 })).toMatch(/stop/i);
    expect(checkAction("CANCEL", { ...base, spentKobo: 100 })).toMatch(/stop/i);
    expect(checkAction("CANCEL", { status: "DRAFT", completedCount: 0, spentKobo: 0 })).toBeNull();
  });
  it("nothing can be done to a finished campaign", () => {
    for (const status of ["COMPLETED", "STOPPED", "REJECTED", "CANCELLED"])
      for (const a of ["PAUSE", "RESUME", "CANCEL", "STOP"] as const) expect(checkAction(a, { ...base, status })).not.toBeNull();
  });
  it("stop works for ACTIVE and PAUSED, not for pending or draft", () => {
    expect(checkAction("STOP", { ...base, completedCount: 5, spentKobo: 500 })).toBeNull();
    expect(checkAction("STOP", { ...base, status: "PAUSED" })).toBeNull();
    expect(checkAction("STOP", { ...base, status: "PENDING_APPROVAL" })).not.toBeNull();
    expect(checkAction("STOP", { ...base, status: "DRAFT" })).not.toBeNull();
  });
});

describe("checkIncrease", () => {
  const c = { status: "ACTIVE", quantity: 100, budgetKobo: 50_000 };
  it("prices the extra quantity at the campaign's own unit price", () => {
    expect(checkIncrease(c, 50, 1000, 500)).toEqual({ costKobo: 25_000, newQuantity: 150 });
  });
  it("rejects over the maximum, bad numbers, wrong status and int overflow", () => {
    expect(checkIncrease(c, 901, 1000, 500)).toHaveProperty("error");
    expect(checkIncrease(c, 0, 1000, 500)).toHaveProperty("error");
    expect(checkIncrease(c, 1.5, 1000, 500)).toHaveProperty("error");
    expect(checkIncrease({ ...c, status: "COMPLETED" }, 10, 1000, 500)).toHaveProperty("error");
    expect(checkIncrease({ ...c, status: "DRAFT" }, 10, 1000, 500)).toHaveProperty("error");
    expect(checkIncrease({ ...c, budgetKobo: MAX_DB_KOBO - 100 }, 10, 1000, 500)).toHaveProperty("error");
  });
});

describe("refundEligibility", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  const done = { status: "COMPLETED", spentKobo: 10_000, spentRefundedKobo: 0, finishedAt: new Date(now.getTime() - 2 * day) };
  it("never permits refunds of delivered engagement spend under the current wallet-return policy", () => {
    const r = refundEligibility(done, now, 7, false);
    expect(r.eligible).toBe(false);
    expect(r.maxRefundKobo).toBe(0);
    expect(r.reason).toMatch(/unspent campaign funds/i);
  });
  it("is not eligible when not finished, nothing spent, window over, or a request is pending", () => {
    expect(refundEligibility({ ...done, status: "ACTIVE" }, now, 7, false).eligible).toBe(false);
    expect(refundEligibility({ ...done, status: "CANCELLED" }, now, 7, false).eligible).toBe(false);
    expect(refundEligibility({ ...done, spentKobo: 0 }, now, 7, false).eligible).toBe(false);
    expect(refundEligibility({ ...done, finishedAt: new Date(now.getTime() - 8 * day) }, now, 7, false).eligible).toBe(false);
    expect(refundEligibility(done, now, 7, true).eligible).toBe(false);
    expect(refundEligibility({ ...done, finishedAt: null }, now, 7, false).eligible).toBe(false);
  });
  it("does not offer refunds even when there is historical delivered spend", () => {
    expect(refundEligibility({ ...done, spentRefundedKobo: 4_000, status: "STOPPED" }, now, 7, false).maxRefundKobo).toBe(0);
  });
});

describe("campaignExpenditure", () => {
  it("separates spent, returned and held money", () => {
    expect(campaignExpenditure({ fundedKobo: 100_000, spentKobo: 30_000, refundedKobo: 70_000, spentRefundedKobo: 5_000 }))
      .toEqual({ fundedKobo: 100_000, spentKobo: 30_000, returnedKobo: 75_000, heldKobo: 0, netSpendKobo: 25_000 });
    expect(campaignExpenditure({ fundedKobo: 100_000, spentKobo: 30_000, refundedKobo: 0, spentRefundedKobo: 0 }).heldKobo).toBe(70_000);
  });
});

describe("cost guard", () => {
  it("refuses totals that would overflow a 32-bit database column", () => {
    expect(calculateCampaignCostKobo(500, 1000)).toBe(500_000);
    expect(calculateCampaignCostKobo(5_000_000, 1000)).toBeNull();
  });
});

describe("submissions under review (Stage 12)", () => {
  it("cancel is blocked while earner submissions are waiting for review; stop is not", () => {
    expect(checkAction("CANCEL", base, 2)).toMatch(/waiting for review/i);
    expect(checkAction("CANCEL", base, 0)).toBeNull();
    expect(checkAction("STOP", base, 2)).toBeNull();
  });
  it("keeps the money for pending submissions out of the immediate refund on pause or stop", () => {
    const c = { fundedKobo: 100_000, spentKobo: 20_000, refundedKobo: 0, unitPriceKobo: 1_000 };
    expect(refundableUnspentKobo(c, 0)).toBe(80_000);
    expect(refundableUnspentKobo(c, 5)).toBe(75_000);
    expect(refundableUnspentKobo(c, 500)).toBe(0);           // never negative
    expect(refundableUnspentKobo({ ...c, refundedKobo: 80_000 }, 0)).toBe(0); // never refunds twice
  });
  it("books balance: after stop with pending, approving and rejecting the pending ones returns exactly the rest", () => {
    const unit = 1_000, funded = 100_000; let spent = 20_000, refunded = 0;
    refunded += refundableUnspentKobo({ fundedKobo: funded, spentKobo: spent, refundedKobo: refunded, unitPriceKobo: unit }, 3); // stop with 3 pending
    spent += unit;      // one pending approved
    refunded += unit * 2; // two pending rejected, released one by one
    expect(spent + refunded).toBe(funded);
  });
});


describe("pause / resume wallet funding", () => {
  it("returns every unspent naira except funds reserved for submissions under review", () => {
    expect(refundableUnspentKobo({ fundedKobo: 100_000, spentKobo: 20_000, refundedKobo: 0, unitPriceKobo: 1_000 }, 3)).toBe(77_000);
  });
  it("re-funds only the amount previously released before a paused campaign can resume", () => {
    const paused = { fundedKobo: 100_000, spentKobo: 20_000, refundedKobo: 77_000, quantity: 100, completedCount: 20, unitPriceKobo: 1_000 };
    expect(campaignResumeTopUpKobo(paused)).toBe(77_000); // pending submissions remain funded
    expect(campaignResumeTopUpKobo({ ...paused, fundedKobo: 177_000, refundedKobo: 77_000 })).toBe(0);
  });
  it("does not top up a campaign whose remaining spots are already covered", () => {
    expect(campaignResumeTopUpKobo({ fundedKobo: 100_000, spentKobo: 20_000, refundedKobo: 0, quantity: 100, completedCount: 20, unitPriceKobo: 1_000 })).toBe(0);
  });
});
