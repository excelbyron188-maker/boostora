import { env } from "../config/env";
import { buildIntegrationStatus } from "../lib/integration-status";
import type { EmailProvider, PaymentProvider, PayoutProvider, StorageProvider } from "./contracts";
import { consoleEmailProvider } from "./providers/console-email";
import { createResendEmailProvider } from "./providers/resend-email";
import { createBrevoEmailProvider } from "./providers/brevo-email";
import { createLocalStorage } from "./providers/local-storage";
import { createCloudinaryStorage } from "./providers/cloudinary-storage";
import { KorapayProvider } from "./providers/korapay";

/**
 * Explicit allow-list for active providers. No provider is inferred from the presence
 * of credentials, and no live integration is enabled by default.
 */
let resendEmailProvider: EmailProvider | null = null;
let brevoEmailProvider: EmailProvider | null = null;

/** Ordered provider chain. Brevo is primary and Resend is the quota fallback in brevo-resend mode. */
export function getEmailProviders(): EmailProvider[] {
  if (env.EMAIL_PROVIDER === "console") return [consoleEmailProvider];
  const providers: EmailProvider[] = [];
  const resendReady = !!(env.RESEND_API_KEY.trim() && env.EMAIL_FROM.trim());
  const brevoReady = !!(env.BREVO_API_KEY.trim() && env.EMAIL_FROM.trim());
  if ((env.EMAIL_PROVIDER === "brevo" || env.EMAIL_PROVIDER === "brevo-resend") && brevoReady) {
    brevoEmailProvider ??= createBrevoEmailProvider({ apiKey: env.BREVO_API_KEY.trim(), from: env.EMAIL_FROM.trim(), replyTo: env.EMAIL_REPLY_TO.trim() || undefined });
    providers.push(brevoEmailProvider);
  }
  if ((env.EMAIL_PROVIDER === "resend" || env.EMAIL_PROVIDER === "brevo-resend") && resendReady) {
    resendEmailProvider ??= createResendEmailProvider({ apiKey: env.RESEND_API_KEY.trim(), from: env.EMAIL_FROM.trim(), replyTo: env.EMAIL_REPLY_TO.trim() || undefined });
    providers.push(resendEmailProvider);
  }
  return providers;
}

export function getEmailProvider(): EmailProvider | null {
  return getEmailProviders()[0] ?? null;
}

let korapayProvider: KorapayProvider | null = null;
export function getPaymentProvider(): PaymentProvider | null {
  if (env.PAYMENT_PROVIDER === "none") return null;
  if (env.PAYMENT_PROVIDER === "korapay") {
    if (!env.KORAPAY_SECRET_KEY.trim()) throw new Error("KORAPAY_SECRET_KEY is required when PAYMENT_PROVIDER=korapay.");
    return (korapayProvider ??= new KorapayProvider(env.KORAPAY_SECRET_KEY.trim()));
  }
  return null;
}

export function getPayoutProvider(): PayoutProvider | null {
  if (env.PAYOUT_PROVIDER === "none") return null;
  if (env.PAYOUT_PROVIDER === "korapay") {
    if (!env.KORAPAY_SECRET_KEY.trim()) throw new Error("KORAPAY_SECRET_KEY is required when PAYOUT_PROVIDER=korapay.");
    return (korapayProvider ??= new KorapayProvider(env.KORAPAY_SECRET_KEY.trim()));
  }
  return null;
}

const cloudinaryReady = () => !!(env.CLOUDINARY_CLOUD_NAME.trim() && env.CLOUDINARY_API_KEY.trim() && env.CLOUDINARY_API_SECRET.trim());
let localStorageProvider: StorageProvider | null = null;
let cloudinaryProvider: StorageProvider | null = null;

/**
 * Proof screenshot storage (Stage 42). The owner approved Cloudinary, so it is selectable, but only by an explicit
 * STORAGE_PROVIDER=cloudinary; having credentials in the environment does not switch anything on.
 * New uploads go to the active provider.
 */
export function getStorageProvider(): StorageProvider {
  return getStorageByName(env.STORAGE_PROVIDER);
}

/**
 * The provider a stored file was saved with (recorded per file), so files saved before a switch can still be read and deleted.
 * Throws if that provider is not configured; callers treat that as a temporary failure and the cleanup job retries later.
 */
export function getStorageByName(name: string): StorageProvider {
  if (name === "local") return (localStorageProvider ??= createLocalStorage(env.UPLOAD_DIR));
  if (name === "cloudinary") {
    if (!cloudinaryReady()) throw new Error("This file is stored in Cloudinary, but the CLOUDINARY_* settings are missing.");
    return (cloudinaryProvider ??= createCloudinaryStorage({ cloudName: env.CLOUDINARY_CLOUD_NAME.trim(), apiKey: env.CLOUDINARY_API_KEY.trim(), apiSecret: env.CLOUDINARY_API_SECRET.trim(), folder: env.CLOUDINARY_FOLDER }));
  }
  throw new Error(`Unknown storage provider "${name}".`);
}

export function integrationStatus() {
  return buildIntegrationStatus({
    paymentProvider: env.PAYMENT_PROVIDER,
    payoutProvider: env.PAYOUT_PROVIDER,
    korapayMode: env.KORAPAY_MODE,
    korapayLiveEnabled: env.KORAPAY_LIVE_ENABLED,
    korapayKeyConfigured: !!env.KORAPAY_SECRET_KEY.trim(),
    storageProvider: env.STORAGE_PROVIDER,
    cloudinaryConfigured: cloudinaryReady(),
    emailProvider: env.EMAIL_PROVIDER,
    resendConfigured: !!(env.RESEND_API_KEY.trim() && env.EMAIL_FROM.trim()),
    brevoConfigured: !!(env.BREVO_API_KEY.trim() && env.EMAIL_FROM.trim()),
    resendWebhookConfigured: !!env.RESEND_WEBHOOK_SECRET.trim(),
    turnstileConfigured: !!env.TURNSTILE_SECRET_KEY.trim(),
    admin2faRequired: env.ADMIN_2FA_REQUIRED,
  });
}
