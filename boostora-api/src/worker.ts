import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { loadSettingsSafely } from "./services/settings";
import { processEmailOutbox } from "./services/email-outbox";
import { expireDueTasks } from "./services/task-spots";
import { sweepProofFiles } from "./services/proof-cleanup";
import { reconcileDueKorapayPayouts } from "./services/korapay-payouts";

/**
 * Dedicated Render background worker. Every task scans durable PostgreSQL state
 * (outbox rows, task expiry, uploaded-file leases, and in-flight withdrawals),
 * so a process restart does not discard pending work. Run one worker instance;
 * individual services use guarded database claims/idempotency for safe retries.
 */
const timers: NodeJS.Timeout[] = [];
let stopping = false;
let running = false;
async function tick(label: string, work: () => Promise<unknown>) {
  if (stopping || running) return;
  running = true;
  try {
    const result = await work();
    if (result && typeof result === "object" && "processed" in result && Number((result as { processed?: number }).processed) > 0) {
      console.log(`[worker] ${label}`, result);
    }
  } catch (error) {
    console.error(`[worker] ${label} failed:`, error instanceof Error ? error.message : "unknown error");
  } finally { running = false; }
}
function schedule(label: string, intervalMs: number, work: () => Promise<unknown>, initialDelay = 0) {
  const first = setTimeout(() => { void tick(label, work); }, initialDelay);
  const repeat = setInterval(() => { void tick(label, work); }, intervalMs);
  timers.push(first, repeat);
}

async function main() {
  await loadSettingsSafely();
  console.log(`[worker] Boostora background worker starting (${env.NODE_ENV}).`);
  schedule("email-outbox", 10_000, () => processEmailOutbox(), 1_000);
  schedule("expire-due-tasks", 5 * 60_000, async () => ({ archived: await expireDueTasks() }), 5_000);
  schedule("proof-cleanup", 30 * 60_000, () => sweepProofFiles(), 15_000);
  schedule("Korapay payout reconciliation", 5 * 60_000, () => reconcileDueKorapayPayouts(), 30_000);
  schedule("settings refresh", 60_000, () => loadSettingsSafely(), 60_000);
  schedule("security-state cleanup", 24 * 60 * 60_000, async () => {
    const now = new Date();
    const [sessions, rateLimits, loginFailures] = await Promise.all([
      prisma.authSession.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: new Date(now.getTime() - 30 * 24 * 60 * 60_000) } }] } }),
      prisma.rateLimitBucket.deleteMany({ where: { expiresAt: { lt: now } } }),
      prisma.loginFailureBucket.deleteMany({ where: { expiresAt: { lt: now } } }),
    ]);
    return { sessions: sessions.count, rateLimits: rateLimits.count, loginFailures: loginFailures.count };
  }, 2 * 60_000);
}

async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker] ${signal} received; stopping background worker.`);
  timers.forEach(clearTimeout);
  timers.forEach(clearInterval);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  try { await prisma.$disconnect(); process.exit(0); }
  catch (error) { console.error("[worker] shutdown failed", error); process.exit(1); }
}
process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
process.on("SIGINT", () => { void shutdown("SIGINT"); });
process.on("unhandledRejection", reason => { console.error("[worker] unhandled rejection", reason); });
process.on("uncaughtException", error => { console.error("[worker] uncaught exception", error); void shutdown("uncaughtException"); });
main().catch(async error => { console.error("[worker] startup failed", error); await prisma.$disconnect(); process.exit(1); });
