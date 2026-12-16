import { afterEach, describe, expect, it, vi } from "vitest";
import { invalidWebhookBucketCount, recordInvalidWebhookSignature } from "../src/lib/webhook-abuse";

describe("invalid webhook signature accounting", () => {
  afterEach(() => vi.restoreAllMocks());
  it("counts invalid signatures in memory without creating database-facing event identifiers", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const provider = `korapay-test-${Date.now()}`;
    expect(recordInvalidWebhookSignature(provider, 1_000)).toBe(1);
    expect(recordInvalidWebhookSignature(provider, 2_000)).toBe(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });
  it("starts a fresh hourly bucket after the window expires", () => {
    const provider = `resend-test-${Date.now()}`;
    expect(recordInvalidWebhookSignature(provider, 1_000)).toBe(1);
    expect(recordInvalidWebhookSignature(provider, 3_602_000)).toBe(1);
  });
  it("bounds the number of in-memory provider buckets", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const before = invalidWebhookBucketCount();
    for (let i = 0; i < 25; i++) recordInvalidWebhookSignature(`bounded-provider-${Date.now()}-${i}`, 50_000 + i);
    expect(invalidWebhookBucketCount()).toBeLessThanOrEqual(16);
  });
});
