import { describe, expect, it } from "vitest";
import { SEED_FAQS, SEED_PRICING_RULES } from "../src/lib/seed-data";

describe("seed data", () => {
  it("has valid pricing rules (reward never above price, min never above max, integer kobo)", () => {
    for (const r of SEED_PRICING_RULES) {
      expect(Number.isInteger(r.unitPriceKobo) && Number.isInteger(r.earnerRewardKobo)).toBe(true);
      expect(r.earnerRewardKobo).toBeLessThanOrEqual(r.unitPriceKobo);
      expect(r.minQuantity).toBeLessThanOrEqual(r.maxQuantity);
      expect(r.engagementType).toMatch(/^[A-Z0-9_]{2,40}$/);
    }
  });
  it("has no duplicate platform and engagement pair", () => {
    const keys = SEED_PRICING_RULES.map(r => `${r.platform}:${r.engagementType}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("covers every service named in the platform description", () => {
    const have = new Set(SEED_PRICING_RULES.map(r => `${r.platform}:${r.engagementType}`));
    for (const k of ["INSTAGRAM:LIKES", "INSTAGRAM:FOLLOWS", "FACEBOOK:LIKES", "FACEBOOK:FOLLOWS", "FACEBOOK:COMMENTS", "TIKTOK:LIKES", "TIKTOK:FOLLOWS", "YOUTUBE:SUBSCRIBERS", "YOUTUBE:LIKES", "YOUTUBE:VIEWS", "MUSIC:STREAMS"]) expect(have.has(k)).toBe(true);
    expect([...have].some(k => k.endsWith(":SHARES"))).toBe(true);
  });
  it("has unique FAQ questions", () => {
    const q = SEED_FAQS.map(f => f.question);
    expect(new Set(q).size).toBe(q.length);
  });
});
