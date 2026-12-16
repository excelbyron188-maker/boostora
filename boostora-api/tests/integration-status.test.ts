import { describe, expect, it } from "vitest";
import { buildIntegrationStatus } from "../src/lib/integration-status";

const base = {
  paymentProvider: "korapay" as const,
  payoutProvider: "korapay" as const,
  korapayMode: "test" as const,
  korapayLiveEnabled: false,
  korapayKeyConfigured: true,
  storageProvider: "cloudinary" as const,
  cloudinaryConfigured: true,
  emailProvider: "resend" as const,
  resendConfigured: true,
  resendWebhookConfigured: true,
  turnstileConfigured: true,
  admin2faRequired: true,
};

describe("secret-free integration status", () => {
  it("reports configured test providers without claiming they are live", () => {
    const status = buildIntegrationStatus(base);
    expect(status.paymentsEnabled).toBe(true);
    expect(status.payoutsEnabled).toBe(true);
    expect(status.emailEnabled).toBe(true);
    expect(status.storageEnabled).toBe(true);
    expect(status.korapayMode).toBe("test");
    expect(status.admin2faRequired).toBe(true);
  });
  it("keeps live transfers disabled unless the explicit live switch is enabled", () => {
    const status = buildIntegrationStatus({ ...base, korapayMode: "live", korapayLiveEnabled: false });
    expect(status.paymentsEnabled).toBe(false);
    expect(status.payoutsEnabled).toBe(false);
  });
  it("reports missing provider configuration and never exposes credentials", () => {
    const status = buildIntegrationStatus({ ...base, korapayKeyConfigured: false, cloudinaryConfigured: false, resendConfigured: false, turnstileConfigured: false });
    expect(status.paymentsEnabled).toBe(false);
    expect(status.payoutsEnabled).toBe(false);
    expect(status.storageEnabled).toBe(false);
    expect(status.emailEnabled).toBe(false);
    expect(JSON.stringify(status)).not.toMatch(/secret|api.?key|token/i);
  });
});
