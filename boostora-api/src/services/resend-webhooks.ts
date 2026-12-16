import { createHmac, timingSafeEqual } from "crypto";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";

export function verifyResendWebhook(rawBody: Buffer, headers: { id?: string; timestamp?: string; signature?: string }) {
  if (!env.RESEND_WEBHOOK_SECRET || !headers.id || !headers.timestamp || !headers.signature) return false;
  const seconds = Number(headers.timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;
  const secret = Buffer.from(env.RESEND_WEBHOOK_SECRET.slice("whsec_".length), "base64");
  const signed = Buffer.from(`${headers.id}.${headers.timestamp}.${rawBody.toString("utf8")}`);
  const expected = createHmac("sha256", secret).update(signed).digest("base64");
  return headers.signature.split(" ").some(part => {
    const [version, value] = part.split(",", 2);
    if (version !== "v1" || !value) return false;
    const a = Buffer.from(value), b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

export async function processResendWebhook(rawBody: Buffer, headers: { id?: string; timestamp?: string; signature?: string }) {
  if (!verifyResendWebhook(rawBody, headers)) return { accepted: false, reason: "INVALID_SIGNATURE" } as const;
  let event: { type?: string; data?: { email_id?: string } };
  try { event = JSON.parse(rawBody.toString("utf8")); } catch { return { accepted: false, reason: "INVALID_JSON" } as const; }
  if (!event.type || !event.data?.email_id) return { accepted: false, reason: "INVALID_EVENT" } as const;
  try {
    await prisma.emailProviderEvent.create({ data: { eventId: headers.id!, eventType: event.type, emailId: event.data.email_id, payload: { type: event.type, email_id: event.data.email_id } } });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return { accepted: true, duplicate: true } as const;
    throw error;
  }
  const state = event.type === "email.delivered" ? "DELIVERED" : event.type === "email.bounced" ? "BOUNCED" : event.type === "email.complained" ? "COMPLAINED" : event.type === "email.delivery_delayed" ? "DELAYED" : null;
  if (state) {
    await prisma.emailOutbox.updateMany({ where: { providerMessageId: event.data.email_id, status: { in: ["SENT", "DELAYED"] } }, data: { status: state, ...(state === "DELIVERED" ? { deliveredAt: new Date() } : {}), ...(state === "BOUNCED" || state === "COMPLAINED" ? { lastError: `Resend event: ${state.toLowerCase()}` } : {}) } });
  }
  await prisma.emailProviderEvent.update({ where: { eventId: headers.id! }, data: { processedAt: new Date() } });
  return { accepted: true, duplicate: false } as const;
}
