import { describe, expect, it } from "vitest";

describe("Stage 24 provider registry", () => {
  it("reports provider selection and activation without exposing secrets", async () => {
    process.env.NODE_ENV = "test";
    process.env.DATABASE_URL = "postgresql://postgres:password@localhost:5432/boostora?schema=public";
    process.env.BANK_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.EMAIL_PROVIDER = "none";
    process.env.PAYMENT_PROVIDER = "none";
    process.env.PAYOUT_PROVIDER = "none";
    process.env.KORAPAY_MODE = "test";
    process.env.KORAPAY_LIVE_ENABLED = "false";
    process.env.STORAGE_PROVIDER = "local";
    const registry = await import("../src/integrations/registry");
    expect(registry.getPaymentProvider()).toBeNull();
    expect(registry.getPayoutProvider()).toBeNull();
    expect(registry.integrationStatus().paymentProvider).toBe("none");
    expect(registry.integrationStatus().payoutProvider).toBe("none");
    expect(registry.integrationStatus().paymentsEnabled).toBe(false);
    expect(registry.integrationStatus().payoutsEnabled).toBe(false);
  });
});
