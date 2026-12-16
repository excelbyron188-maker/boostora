import { describe, expect, it } from "vitest";
import {
  calculateCommissionKobo,
  generateReferralCode,
  normalizeReferralCode,
  normalizeSocialUsername,
} from "../src/lib/pure";

describe("referral and social-account pure rules", () => {
  it("calculates commissions in integer kobo and rounds down", () => {
    expect(calculateCommissionKobo(10_001, 1_000)).toBe(1_000);
    expect(calculateCommissionKobo(99, 500)).toBe(4);
    expect(calculateCommissionKobo(10_000, 0)).toBe(0);
  });

  it("uses the exact integer floor formula for approved advertiser spend", () => {
    expect(calculateCommissionKobo(12_345, 500)).toBe(617);
  });

  it("rejects unsafe or non-positive commission inputs", () => {
    expect(calculateCommissionKobo(0, 1_000)).toBe(0);
    expect(calculateCommissionKobo(-1, 1_000)).toBe(0);
    expect(calculateCommissionKobo(Number.MAX_SAFE_INTEGER + 1, 1_000)).toBe(0);
    expect(calculateCommissionKobo(10_000, 10_000.5)).toBe(0);
  });

  it("normalizes social usernames and referral codes consistently", () => {
    expect(normalizeSocialUsername("  @@Some.User_1  ")).toBe("some.user_1");
    expect(normalizeReferralCode("  boost-abc234  ")).toBe("BOOST-ABC234");
  });

  it("generates referral codes with a bounded readable format", () => {
    const code = generateReferralCode("online.trader_2026");
    expect(code).toMatch(/^ONLINETR-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    expect(code.length).toBeLessThanOrEqual(15);
  });
});
