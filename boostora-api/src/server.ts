import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env";
import { authRouter } from "./routes/auth.routes";
import { googleAuthRouter } from "./routes/google-auth.routes";
import { healthRouter } from "./routes/health.routes";
import { adminRouter } from "./routes/admin.routes";
import { tasksRouter } from "./routes/tasks.routes";
import { campaignsRouter } from "./routes/campaigns.routes";
import { walletRouter } from "./routes/wallet.routes";
import { financialRouter } from "./routes/financial.routes";
import { adminBusinessRouter } from "./routes/admin-business.routes";
import { referralsRouter } from "./routes/referrals.routes";
import { socialAccountsRouter } from "./routes/social-accounts.routes";
import { notificationsRouter, announcementsRouter } from "./routes/notifications.routes";
import { supportRouter } from "./routes/support.routes";
import { adminCampaignsRouter } from "./routes/admin-campaigns.routes";
import { pricingRouter } from "./routes/pricing.routes";
import { uploadsRouter } from "./routes/uploads.routes";
import { adminReviewRouter } from "./routes/admin-review.routes";
import { adminSystemRouter } from "./routes/admin-system.routes";
import { apiKeysRouter } from "./routes/api-keys.routes";
import { publicApiRouter } from "./routes/public-api.routes";
import { adminReportsRouter } from "./routes/admin-reports.routes";
import { loadSettingsSafely } from "./services/settings";
import { expireDueTasks } from "./services/task-spots";
import { sweepProofFiles } from "./services/proof-cleanup";
import { processEmailOutbox } from "./services/email-outbox";
import { notFound, errorHandler } from "./middleware/errors";
import { rateLimit, inMemoryGlobalRateLimit, sweepGlobalRateLimit } from "./lib/rate-limit";
import { isAllowedFrontendOrigin } from "./lib/cookie-rules";
import { prisma } from "./lib/prisma";
import { processKorapayWebhook } from "./services/korapay-deposits";
import { processResendWebhook } from "./services/resend-webhooks";
import { processKorapayPayoutWebhook, reconcileDueKorapayPayouts } from "./services/korapay-payouts";

const app = express();
// Express uses only the explicitly configured reverse-proxy hop count for client IPs and audit logs.
app.set("trust proxy", env.TRUST_PROXY_HOPS);
app.use(helmet());
app.disable("x-powered-by");
app.use(cors({ origin: (origin, callback) => callback(null, isAllowedFrontendOrigin(origin, env.FRONTEND_ORIGIN) ? env.FRONTEND_ORIGIN : false), methods: ["GET", "POST", "PATCH", "PUT", "DELETE"], allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "X-CSRF-Token"], credentials: true, maxAge: 600 }));
// Safety net for the whole API, per IP. Sensitive routes (login, register, withdrawals, uploads...) have their own tighter limits.
app.use("/api", inMemoryGlobalRateLimit());
// Bound per-process limiter memory; expired keys are swept once per minute.
setInterval(sweepGlobalRateLimit, 60_000).unref();
// Korapay requires signature validation against its documented data-object serialization.
// Keep the original request bytes by mounting this route before express.json().
app.post("/api/webhooks/korapay", express.raw({ type: "application/json", limit: "256kb" }), async (req, res) => {
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const signature = req.header("x-korapay-signature");
    const payout = await processKorapayPayoutWebhook(raw, signature, req.ip);
    const result = !payout.accepted && (payout.reason === "INVALID_EVENT" || payout.reason === "PAYOUTS_DISABLED")
      ? await processKorapayWebhook(raw, signature, req.ip)
      : payout;
    // Korapay retries non-200 responses for up to 72 hours. Invalid signatures are acknowledged but never processed.
    return res.status(200).json({ received: true, ...result });
  } catch (error) {
    console.error("Korapay webhook processing failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(500).json({ received: false });
  }
});
app.post("/api/webhooks/resend", rateLimit({ name: "resend-webhook", max: 300, windowMs: 60_000 }), express.raw({ type: "application/json", limit: "256kb" }), async (req, res) => {
  try {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const result = await processResendWebhook(raw, { id: req.header("svix-id"), timestamp: req.header("svix-timestamp"), signature: req.header("svix-signature") });
    if (!result.accepted && result.reason === "INVALID_SIGNATURE") return res.status(401).json({ received: false });
    return res.status(200).json({ received: true, ...result });
  } catch (error) { console.error("Resend webhook failed:", error instanceof Error ? error.message : "unknown error"); return res.status(500).json({ received: false }); }
});
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/", (_req, res) => res.json({ name: "Boostora API", version: "0.1.0", docs: "See repository-root DEPLOYMENT.md and SECURITY.md" }));
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/auth/google", googleAuthRouter);
app.use("/api/admin", adminRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/campaigns", campaignsRouter);
app.use("/api/wallet", walletRouter);
app.use("/api/financial", financialRouter);
app.use("/api/admin/business", adminBusinessRouter);
app.use("/api/admin", adminCampaignsRouter);
app.use("/api/admin/review", adminReviewRouter);
app.use("/api/admin", adminSystemRouter);
app.use("/api/referrals", referralsRouter);
app.use("/api/social-accounts", socialAccountsRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/announcements", announcementsRouter);
app.use("/api/support", supportRouter);
app.use("/api/pricing", pricingRouter);
app.use("/api/uploads", uploadsRouter);
app.use("/api/api-keys", apiKeysRouter);
app.use("/api/v1", publicApiRouter);
app.use("/api/admin/reports", adminReportsRouter);
app.use(notFound);
app.use(errorHandler);

// Platform settings: load admin overrides before taking requests, then refresh every minute (covers a second server process).
loadSettingsSafely().then(() => {
  setInterval(() => loadSettingsSafely(), 60_000).unref();
  const server = app.listen(env.PORT, () => console.log(`Boostora API listening on http://localhost:${env.PORT}`));

  // Finish in-flight requests, close the database, then exit (PM2 / systemd send SIGTERM on restart and deploy).
  let stopping = false;
  const shutdown = (signal: string) => {
    if (stopping) return; stopping = true;
    console.log(`${signal} received, shutting down.`);
    const force = setTimeout(() => process.exit(1), 10_000); force.unref();
    server.close(async () => { try { await prisma.$disconnect(); } finally { process.exit(0); } });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
});

// Production background work belongs to the dedicated Render worker only.
// For a local single-process development setup, RUN_JOBS_IN_API=true opts into the same jobs.
const cleanupSecurityState = async () => {
  const now = new Date();
  await Promise.all([
    prisma.authSession.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: new Date(now.getTime() - 30 * 24 * 60 * 60_000) } }] } }),
    prisma.rateLimitBucket.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.loginFailureBucket.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
};

if (env.RUN_JOBS_IN_API) {
  let processingEmails = false;
  let sweepingProofs = false;
  const runEmails = async () => {
    if (processingEmails) return;
    processingEmails = true;
    try { await processEmailOutbox(); }
    catch (error) { console.error("Email outbox worker failed:", error instanceof Error ? error.message : "unknown error"); }
    finally { processingEmails = false; }
  };
  const runProofSweep = async () => {
    if (sweepingProofs) return;
    sweepingProofs = true;
    try { await sweepProofFiles(); }
    catch (error) { console.error("Proof cleanup failed:", error instanceof Error ? error.message : "unknown error"); }
    finally { sweepingProofs = false; }
  };
  setInterval(runEmails, 10_000).unref();
  setTimeout(runEmails, 2_000).unref();
  setInterval(() => expireDueTasks().catch(error => console.error("Task expiry failed:", error instanceof Error ? error.message : "unknown error")), 5 * 60_000).unref();
  setTimeout(() => expireDueTasks().catch(error => console.error("Initial task expiry failed:", error instanceof Error ? error.message : "unknown error")), 5_000).unref();
  setInterval(runProofSweep, 30 * 60_000).unref();
  setTimeout(runProofSweep, 15_000).unref();
  setInterval(() => reconcileDueKorapayPayouts().catch(error => console.error("Payout reconciliation failed:", error instanceof Error ? error.message : "unknown error")), 5 * 60_000).unref();
  setTimeout(() => reconcileDueKorapayPayouts().catch(error => console.error("Initial payout reconciliation failed:", error instanceof Error ? error.message : "unknown error")), 30_000).unref();
  setInterval(() => cleanupSecurityState().catch(error => console.error("Security-state cleanup failed:", error instanceof Error ? error.message : "unknown error")), 24 * 60 * 60_000).unref();
  console.warn("RUN_JOBS_IN_API=true: this API process is also running local background jobs. Do not enable this on Render production.");
}

// A bug that escapes every handler must not leave the server running in an unknown state: log it and exit so the process manager restarts it.
process.on("unhandledRejection", reason => { console.error("Unhandled rejection", reason); });
process.on("uncaughtException", error => { console.error("Uncaught exception", error); process.exit(1); });
