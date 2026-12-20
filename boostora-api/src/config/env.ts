import "dotenv/config";
import { z } from "zod";
import { productionProblems, productionWarnings } from "../lib/prod-checks";
import { storageConfigProblems } from "../lib/storage-rules";
import { parseTrustProxyHops } from "../lib/proxy-rules";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  TRUST_PROXY_HOPS: z.string().optional().transform(value => parseTrustProxyHops(value)),
  RUN_JOBS_IN_API: z.enum(["true", "false"]).default(process.env.NODE_ENV === "production" ? "false" : "true").transform(v => v === "true"),
  DATABASE_URL: z.string().url(),
  ADMIN_2FA_REQUIRED: z.enum(["true", "false"]).default("true").transform(v => v === "true"),
  ALLOW_ADMIN_WITHOUT_2FA: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:3000"),
  // Temporary opt-in for Render-hosted testing only. Keep false for a public production launch.
  ALLOW_RENDER_TESTING: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  API_URL: z.string().url().default("http://localhost:4000"),
  // 32-byte key as 64 hex characters. Encrypts bank account numbers. Losing it makes saved bank numbers unreadable.
  BANK_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, "BANK_ENCRYPTION_KEY must be 64 hex characters (32 bytes)."),
  MIN_WITHDRAWAL_KOBO: z.coerce.number().int().min(0).max(2_000_000_000).default(500000),
  ADVERTISER_DEPOSIT_HOLD_DAYS: z.coerce.number().int().min(0).max(90).default(14),
  EARNER_FIRST_WITHDRAWAL_REVIEW: z.enum(["true", "false"]).default("true").transform(v => v === "true" ? 1 : 0),
  BANK_ACCOUNT_COOLDOWN_HOURS: z.coerce.number().int().min(0).max(720).default(48),
  PASSWORD_CHANGE_WITHDRAWAL_HOLD_HOURS: z.coerce.number().int().min(0).max(720).default(24),
  ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO: z.coerce.number().int().min(0).max(2_000_000_000).default(5_000_000),
  MANUAL_DEPOSIT_MAX_KOBO: z.coerce.number().int().min(100).max(2_000_000_000).default(100_000_000),
  REFERRAL_MAX_COMMISSION_PER_DAY_KOBO: z.coerce.number().int().min(0).max(100_000_000).default(5_000_000),
  // Days after a campaign finishes during which the advertiser may request a refund for delivered work.
  REFUND_WINDOW_DAYS: z.coerce.number().int().min(0).max(90).default(7),
  // Task proof rules (Stage 13).
  UPLOAD_DIR: z.string().default("./uploads"),
  MAX_UPLOAD_BYTES: z.coerce.number().int().min(50_000).max(10_000_000).default(2_000_000),
  // Where proof screenshots are kept (Stage 42). `local` = this server's disk (UPLOAD_DIR). `cloudinary` = private Cloudinary storage.
  STORAGE_PROVIDER: z.enum(["local", "cloudinary"]).default("local"),
  CLOUDINARY_CLOUD_NAME: z.string().default(""),
  CLOUDINARY_API_KEY: z.string().default(""),
  CLOUDINARY_API_SECRET: z.string().default(""),
  CLOUDINARY_FOLDER: z.string().default("boostora/proofs"),
  // A screenshot that was uploaded but never attached to a submission is deleted after this many hours.
  PROOF_ORPHAN_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  TASK_MIN_SECONDS: z.coerce.number().int().min(0).max(3600).default(10),            // earliest a proof may be submitted after pressing Start
  TASK_START_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(120),  // how long a Start stays valid
  MAX_SUBMISSION_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(3),        // per earner per task (cancelled attempts do not count)
  // Fraud monitoring thresholds (Stage 14). Simple rule-based checks; an admin decides what to do with a flag.
  FRAUD_FAST_SECONDS: z.coerce.number().int().min(0).max(3600).default(20),           // proof sent this soon after Start is flagged (LOW)
  FRAUD_VELOCITY_PER_HOUR: z.coerce.number().int().min(2).max(1000).default(15),      // this many submissions by one earner in an hour is flagged
  FRAUD_REJECTIONS_7D: z.coerce.number().int().min(2).max(1000).default(5),           // this many rejections in 7 days (and more than half of reviewed) is flagged
  FRAUD_SHARED_IP_USERS: z.coerce.number().int().min(2).max(100).default(3),          // this many different earners submitting from one IP in 24 hours is flagged
  // Resend is an explicit opt-in. The API key is server-only.
  EMAIL_PROVIDER: z.enum(["none", "console", "resend", "brevo", "brevo-resend"]).default("resend"),
  // For brevo-resend, Brevo is attempted first and Resend is used when Brevo reports quota/rate-limit exhaustion.
  BREVO_API_KEY: z.string().default(""),
  // Keep a small buffer below Brevo Free's 300/day ceiling; remaining mail can use Resend.
  BREVO_DAILY_LIMIT: z.coerce.number().int().min(1).max(300).default(280),
  RESEND_API_KEY: z.string().default(""),
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  TURNSTILE_SECRET_KEY: z.string().default(""),
  RESEND_WEBHOOK_SECRET: z.string().default(""),
  EMAIL_FROM: z.string().default(""),
  EMAIL_REPLY_TO: z.string().default(""),
  EMAIL_WORKER_BATCH: z.coerce.number().int().min(1).max(100).default(20),
  EMAIL_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  PAYMENT_PROVIDER: z.enum(["none", "korapay"]).default("none"),
  KORAPAY_SECRET_KEY: z.string().default(""),
  KORAPAY_MODE: z.enum(["test", "live"]).default("test"),
  KORAPAY_LIVE_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  KORAPAY_MIN_DEPOSIT_KOBO: z.coerce.number().int().min(100).max(2_000_000_000).default(100000),
  KORAPAY_MAX_DEPOSIT_KOBO: z.coerce.number().int().min(100).max(2_000_000_000).default(100000000),
  KORAPAY_CHECKOUT_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  PAYOUT_PROVIDER: z.enum(["none", "korapay"]).default("none"),
  // Minimum age before an administrator may explicitly confirm that an untraceable payout was never sent.
  PAYOUT_NOT_FOUND_GRACE_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  SUPPORT_EMAIL: z.string().default(""),
  SUPPORT_WHATSAPP: z.string().default(""),
  SUPPORT_TELEGRAM: z.string().default(""),
  SUPPORT_HOURS: z.string().default(""),
  // Referral commission rates in basis points (100 bps = 1%). Applied with integer math.
  REFERRAL_EARNER_COMMISSION_BPS: z.coerce.number().int().min(0).max(10000).default(1000),
  REFERRAL_ADVERTISER_COMMISSION_BPS: z.coerce.number().int().min(0).max(10000).default(500),
  // When true, earners need a VERIFIED social account on a task's platform before submitting proof.
  REQUIRE_VERIFIED_SOCIAL_ACCOUNT: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
});

export const env = schema.parse(process.env);
if (env.EMAIL_PROVIDER === "brevo" || env.EMAIL_PROVIDER === "brevo-resend") {
  if (!env.BREVO_API_KEY.trim()) throw new Error("BREVO_API_KEY is required when EMAIL_PROVIDER is brevo or brevo-resend.");
  if (!env.EMAIL_FROM.trim()) throw new Error("EMAIL_FROM is required when EMAIL_PROVIDER is brevo or brevo-resend.");
  const fromAddress = /<([^<>]+)>/.exec(env.EMAIL_FROM)?.[1] ?? env.EMAIL_FROM;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) throw new Error("EMAIL_FROM must be a verified sender email, optionally formatted as Boostora <mail@your-domain.com>.");
}
if (env.EMAIL_PROVIDER === "brevo-resend" && !env.RESEND_API_KEY.trim()) throw new Error("RESEND_API_KEY is required when EMAIL_PROVIDER=brevo-resend.");
if ((env.EMAIL_PROVIDER === "resend" || env.EMAIL_PROVIDER === "brevo-resend") && env.RESEND_API_KEY.trim()) {
  const fromAddress = /<([^<>]+)>/.exec(env.EMAIL_FROM)?.[1] ?? env.EMAIL_FROM;
  if (env.RESEND_WEBHOOK_SECRET && !env.RESEND_WEBHOOK_SECRET.startsWith("whsec_")) throw new Error("RESEND_WEBHOOK_SECRET must be the signing secret from your Resend webhook.");
  if (!env.EMAIL_FROM.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) throw new Error("EMAIL_FROM must be a verified sender email, optionally formatted as Boostora <mail@your-domain.com>.");
  if (env.EMAIL_REPLY_TO && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.EMAIL_REPLY_TO)) throw new Error("EMAIL_REPLY_TO must be a valid email address.");
}
if (!!env.GOOGLE_CLIENT_ID.trim() !== !!env.GOOGLE_CLIENT_SECRET.trim()) throw new Error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be configured to enable Google sign-in.");
if (env.PAYMENT_PROVIDER === "korapay" || env.PAYOUT_PROVIDER === "korapay") {
  if (!env.KORAPAY_SECRET_KEY.trim()) throw new Error("Korapay requires a server-side KORAPAY_SECRET_KEY.");
  if (env.KORAPAY_MODE === "test" && !env.KORAPAY_SECRET_KEY.startsWith("sk_test_")) throw new Error("KORAPAY_MODE=test requires a Korapay test secret key (sk_test_...).");
  if (env.KORAPAY_MODE === "live" && !env.KORAPAY_SECRET_KEY.startsWith("sk_live_")) throw new Error("KORAPAY_MODE=live requires a Korapay live secret key (sk_live_...).");
  if (env.KORAPAY_MODE === "live" && !env.KORAPAY_LIVE_ENABLED) throw new Error("Live Korapay is disabled. Set KORAPAY_LIVE_ENABLED=true only after sandbox acceptance.");
  if (env.PAYOUT_PROVIDER === "korapay" && !env.API_URL.startsWith("https://")) throw new Error("PAYOUT_PROVIDER=korapay requires a public HTTPS API_URL for Korapay payout webhooks.");
}
const storageProblems = storageConfigProblems(env);
if (storageProblems.length) { console.error(`\nStorage configuration problem:\n - ${storageProblems.join("\n - ")}\n`); process.exit(1); }
// Refuse to start a live server with development defaults.
const problems = productionProblems({ ...env, ALLOW_RENDER_TESTING: env.ALLOW_RENDER_TESTING });
if (problems.length) { console.error(`\nUnsafe production configuration:\n - ${problems.join("\n - ")}\n`); process.exit(1); }
if (env.NODE_ENV === "production" && !env.ADMIN_2FA_REQUIRED && env.ALLOW_ADMIN_WITHOUT_2FA) {
  console.error("EMERGENCY SECURITY OVERRIDE ACTIVE: administrator two-factor authentication is disabled. Disable this override immediately.");
  setInterval(() => console.error("EMERGENCY SECURITY OVERRIDE STILL ACTIVE: ADMIN_2FA_REQUIRED is bypassed by ALLOW_ADMIN_WITHOUT_2FA=true."), 60_000);
}
const warnings = productionWarnings(env);
if (warnings.length) console.warn(`\nProduction notice:\n - ${warnings.join("\n - ")}\n`);
