import { describe, expect, it } from "vitest";
import { buildAdvertiserActivity, statusBreakdown } from "../src/lib/advertiser-dashboard";
import type { OrderEvent } from "../src/lib/advertiser-api";
import type { WalletTransaction } from "../src/lib/earner-api";

describe("statusBreakdown", () => {
  it("lists only statuses with campaigns, in lifecycle order", () => {
    expect(statusBreakdown({ COMPLETED: 2, ACTIVE: 1, PAUSED: 0, DRAFT: 3 })).toEqual([{ status: "DRAFT", count: 3 }, { status: "ACTIVE", count: 1 }, { status: "COMPLETED", count: 2 }]);
  });
  it("is empty with no campaigns", () => expect(statusBreakdown({})).toEqual([]));
});

const ev = (o: Partial<OrderEvent>): OrderEvent => ({ id: "e1", type: "APPROVED", amountKobo: null, quantityDelta: null, note: null, createdAt: "2026-12-10T10:00:00Z", campaign: { id: "c1", title: "Promo", platform: "INSTAGRAM", engagementType: "LIKE" }, ...o });
const dep = (o: Partial<WalletTransaction>): WalletTransaction => ({ id: "d1", type: "DEPOSIT", status: "COMPLETED", amountKobo: 1_000_000, reference: "R", description: "Manual deposit", createdAt: "2026-12-11T10:00:00Z", ...o });

describe("buildAdvertiserActivity", () => {
  it("is empty when there is no data", () => expect(buildAdvertiserActivity([], [])).toEqual([]));
  it("merges campaign events and completed deposits, newest first", () => {
    const items = buildAdvertiserActivity([ev({})], [dep({})]);
    expect(items.map(i => i.id)).toEqual(["d-d1", "e-e1"]);
    expect(items[0]).toMatchObject({ title: "Deposit recorded", amountKobo: 1_000_000, credit: true });
    expect(items[1]).toMatchObject({ title: "Approved", detail: "Promo", href: "/advertiser/campaigns/c1" });
  });
  it("ignores other transaction types and non-completed deposits", () => {
    expect(buildAdvertiserActivity([], [dep({ type: "REFUND" }), dep({ id: "d2", status: "PENDING" })])).toEqual([]);
  });
  it("keeps real event amounts and respects the limit", () => {
    const items = buildAdvertiserActivity([ev({ id: "a", type: "UNSPENT_REFUNDED", amountKobo: 250_000 }), ev({ id: "b", createdAt: "2026-12-09T10:00:00Z" })], [], 1);
    expect(items).toHaveLength(1);
    expect(items[0].amountKobo).toBe(250_000);
  });
});
