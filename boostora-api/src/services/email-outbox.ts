
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { getEmailProviders } from "../integrations/registry";

export type EmailInput = { to: string; subject: string; text: string; html?: string; category?: string; expiresAt?: Date };
export async function enqueueEmail(input: EmailInput) {
  return prisma.emailOutbox.create({ data: { recipient: input.to, subject: input.subject, textBody: input.text, htmlBody: input.html, category: input.category ?? "SYSTEM", maxAttempts: env.EMAIL_MAX_ATTEMPTS, ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}) } });
}

/** Persistent, restart-safe worker. Claims rows atomically so multiple API instances do not send the same email. */
export async function processEmailOutbox(batchSize = env.EMAIL_WORKER_BATCH) {
  const now = new Date();
  // Expire sensitive verification/reset content even when email delivery is not configured.
  await prisma.emailOutbox.updateMany({ where: { status: { in: ["PENDING", "FAILED"] }, expiresAt: { lte: now } }, data: { status: "EXPIRED", textBody: "[expired]", htmlBody: null, lockedAt: null } });
  await prisma.emailOutbox.updateMany({ where: { status: "SENDING", lockedAt: { lt: new Date(Date.now() - 120_000) } }, data: { status: "PENDING", lockedAt: null, nextAttemptAt: now } });
  const providers = getEmailProviders();
  if (!providers.length) return { processed: 0, accepted: 0, failed: 0, disabled: true };
  const due = await prisma.emailOutbox.findMany({ where: { status: "PENDING", nextAttemptAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: { createdAt: "asc" }, take: batchSize, select: { id: true } });
  let accepted = 0, failed = 0, processed = 0;
  for (const row of due) {
    const claimed = await prisma.emailOutbox.updateMany({ where: { id: row.id, status: "PENDING", nextAttemptAt: { lte: now } }, data: { status: "SENDING", lockedAt: now, attempts: { increment: 1 } } });
    if (!claimed.count) continue;
    processed++;
    const item = await prisma.emailOutbox.findUnique({ where: { id: row.id } });
    if (!item) continue;
    try {
      let result: Awaited<ReturnType<typeof providers[number]["send"]>> | null = null;
      let lastError: unknown;
      for (let index = 0; index < providers.length; index++) {
        const provider = providers[index];
        try {
          result = await provider.send({ to: item.recipient, subject: item.subject, text: item.textBody, html: item.htmlBody ?? undefined, idempotencyKey: `boostora-email-${item.id}` });
          if (!result.accepted) throw new Error("Provider did not accept the message.");
          break;
        } catch (error) {
          lastError = error;
          // Only switch providers when the primary explicitly reports quota/rate-limit exhaustion.
          // Other failures are retried normally; blindly sending through a second provider could duplicate mail.
          if (index < providers.length - 1 && provider.name === "brevo" && isQuotaExhaustion(error)) continue;
          throw error;
        }
      }
      if (!result) throw lastError ?? new Error("No email provider accepted the message.");
      await prisma.emailOutbox.update({ where: { id: item.id }, data: { status: "SENT", acceptedAt: new Date(), providerMessageId: result.providerMessageId, lastError: null, lockedAt: null, textBody: "[sent]", htmlBody: null } });
      if (result.providerMessageId) await applyStoredProviderEvents(result.providerMessageId);
      accepted++;
    } catch (error) {
      const message = safeError(error);
      const terminal = item.attempts >= item.maxAttempts;
      const delayMs = Math.min(6 * 60 * 60_000, 30_000 * (2 ** Math.max(0, item.attempts - 1)));
      await prisma.emailOutbox.update({ where: { id: item.id }, data: { status: terminal ? "FAILED" : "PENDING", nextAttemptAt: new Date(Date.now() + delayMs), lastError: message, lockedAt: null } });
      failed++;
    }
  }
  return { processed, accepted, failed, disabled: false };
}
function isQuotaExhaustion(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /(?:429|rate.?limit|daily.?limit|quota|too many requests|limit exceeded)/i.test(message);
}
function safeError(error: unknown) { const raw = error instanceof Error ? error.message : "Unknown email provider error"; return raw.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 500); }


/** Covers the race where Resend's webhook reaches us before the send API response is persisted. */
async function applyStoredProviderEvents(emailId: string) {
  const events = await prisma.emailProviderEvent.findMany({ where: { emailId }, orderBy: { receivedAt: "desc" }, take: 10, select: { eventType: true, receivedAt: true } });
  const terminal = events.find(e => ["email.delivered", "email.bounced", "email.complained"].includes(e.eventType));
  const chosen = terminal ?? events.find(e => e.eventType === "email.delivery_delayed");
  if (!chosen) return;
  const status = chosen.eventType === "email.delivered" ? "DELIVERED" : chosen.eventType === "email.bounced" ? "BOUNCED" : chosen.eventType === "email.complained" ? "COMPLAINED" : "DELAYED";
  await prisma.emailOutbox.updateMany({ where: { providerMessageId: emailId, status: { in: ["SENT", "DELAYED"] } }, data: { status, ...(status === "DELIVERED" ? { deliveredAt: chosen.receivedAt } : {}), ...(status === "BOUNCED" || status === "COMPLAINED" ? { lastError: `Resend event: ${status.toLowerCase()}` } : {}) } });
}
