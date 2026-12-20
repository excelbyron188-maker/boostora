export type IntegrationConfig = {
  paymentProvider: "none" | "korapay";
  payoutProvider: "none" | "korapay";
  korapayMode: "test" | "live";
  korapayLiveEnabled: boolean;
  korapayKeyConfigured: boolean;
  storageProvider: "local" | "cloudinary";
  cloudinaryConfigured: boolean;
  emailProvider: "none" | "console" | "resend" | "brevo" | "brevo-resend";
  resendConfigured: boolean;
  brevoConfigured?: boolean;
  resendWebhookConfigured?: boolean;
  turnstileConfigured: boolean;
  admin2faRequired: boolean;
};

/** Safe, secret-free snapshot of integration configuration for the admin dashboard. */
export function buildIntegrationStatus(config: IntegrationConfig) {
  return {
    ...config,
    paymentsEnabled: config.paymentProvider === "korapay" && config.korapayKeyConfigured && (config.korapayMode !== "live" || config.korapayLiveEnabled),
    payoutsEnabled: config.payoutProvider === "korapay" && config.korapayKeyConfigured && (config.korapayMode !== "live" || config.korapayLiveEnabled),
    emailEnabled: (config.emailProvider === "resend" && config.resendConfigured) || (config.emailProvider === "brevo" && !!config.brevoConfigured) || (config.emailProvider === "brevo-resend" && !!config.brevoConfigured && config.resendConfigured),
    storageEnabled: config.storageProvider === "local" || (config.storageProvider === "cloudinary" && config.cloudinaryConfigured),
  };
}
