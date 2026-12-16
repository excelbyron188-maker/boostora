import { enqueueEmail } from "./email-outbox";
import { env } from "../config/env";
import { getEmailProvider } from "../integrations/registry";
export type Mail = { to: string; subject: string; text: string; html?: string; link?: string; category?: string; expiresAt?: Date };
/** Queue acceptance is not delivery. The durable worker performs actual Resend delivery and records its result. */
export async function sendMail(mail: Mail): Promise<{ delivered: false; queued: boolean; outboxId?: string }> {
  // Preserve the old developer-only workflow: print verification/reset links locally, never count them as delivered.
  if (env.EMAIL_PROVIDER === "console" && env.NODE_ENV !== "production") {
    await getEmailProvider()?.send(mail);
    return { delivered: false, queued: false };
  }
  const html = mail.html ?? `<p>${escapeHtml(mail.text).replace(/\n/g,"<br>")}</p>${mail.link ? `<p><a href="${escapeHtml(mail.link)}">Continue to Boostora</a></p>` : ""}`;
  const row = await enqueueEmail({ ...mail, html });
  return { delivered: false, queued: true, outboxId: row.id };
}
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]!)); }
