import { describe, expect, it } from "vitest";
import { buildActivity, greetingFor, withdrawAvailability } from "../src/lib/earner-dashboard";
import type { HistoryItem, WalletTransaction } from "../src/lib/earner-api";

describe("greetingFor", () => {
  it("uses the time of day and the first name", () => {
    expect(greetingFor(8, "Ada")).toBe("Good morning, Ada.");
    expect(greetingFor(13, " Ada ")).toBe("Good afternoon, Ada.");
    expect(greetingFor(19, "Ada")).toBe("Good evening, Ada.");
    expect(greetingFor(2, "Ada")).toBe("Good evening, Ada.");
  });
  it("copes with a missing name", () => { expect(greetingFor(9)).toBe("Good morning."); expect(greetingFor(9, "  ")).toBe("Good morning."); expect(greetingFor(9, null)).toBe("Good morning."); });
});

describe("withdrawAvailability", () => {
  it("is unavailable for a restricted account", () => expect(withdrawAvailability({ status: "RESTRICTED", availableKobo: 10_000_000, minKobo: 1 })).toEqual({ available: false, reason: "Account under review" }));
  it("is unavailable below the minimum", () => expect(withdrawAvailability({ status: "ACTIVE", availableKobo: 100, minKobo: 500_000 }).available).toBe(false));
  it("is available at or above the minimum", () => expect(withdrawAvailability({ status: "ACTIVE", availableKobo: 500_000, minKobo: 500_000 }).available).toBe(true));
  it("never blocks on unknown values", () => expect(withdrawAvailability({}).available).toBe(true));
});

const tx = (o: Partial<WalletTransaction>): WalletTransaction => ({ id: "t1", type: "WITHDRAWAL", status: "PENDING", amountKobo: -500_000, reference: "R", description: "Withdrawal", createdAt: "2026-12-10T10:00:00Z", ...o });
const sub = (o: Partial<HistoryItem>): HistoryItem => ({ id: "s1", status: "APPROVED", reviewReason: null, blocksResubmission: false, rewardKobo: 5000, proofText: null, proofUrl: null, proofFileKey: null, createdAt: "2026-12-09T10:00:00Z", reviewedAt: "2026-12-11T10:00:00Z", taskId: "k", startedAt: null, updatedAt: "2026-12-11T10:00:00Z", task: { title: "Like a post", platform: "INSTAGRAM", engagementType: "LIKE", targetUrl: "https://x" }, ...o });

describe("buildActivity", () => {
  it("is empty when there is no data", () => expect(buildActivity([], [])).toEqual([]));
  it("shows approved submissions with the real reward and skips task reward transactions", () => {
    const items = buildActivity([tx({ id: "r", type: "TASK_REWARD", status: "COMPLETED", amountKobo: 5000 })], [sub({})]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: "Task approved, reward credited", amountKobo: 5000, credit: true });
  });
  it("orders newest first and carries withdrawal status without a credit sign", () => {
    const items = buildActivity([tx({})], [sub({})]);
    expect(items.map(i => i.id)).toEqual(["s-s1", "t-t1"]);
    expect(items[1]).toMatchObject({ amountKobo: 500_000, credit: false, status: "PENDING" });
  });
  it("labels rejected and pending submissions without amounts and respects the limit", () => {
    const items = buildActivity([], [sub({ id: "a", status: "REJECTED" }), sub({ id: "b", status: "PENDING" }), sub({ id: "c", status: "CANCELLED" })], 1);
    expect(items).toHaveLength(1);
    const all = buildActivity([], [sub({ id: "a", status: "REJECTED" }), sub({ id: "b", status: "PENDING", createdAt: "2026-12-12T10:00:00Z" })]);
    expect(all.every(i => i.amountKobo === undefined)).toBe(true);
  });
});
