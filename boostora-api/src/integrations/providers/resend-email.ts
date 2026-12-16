import type { EmailProvider } from "../contracts";

/** Resend REST adapter. Uses Node's built-in fetch; no SDK or client-side secret exposure. */
export function createResendEmailProvider(input: { apiKey: string; from: string; replyTo?: string }) : EmailProvider {
  return {
    name: "resend",
    async send(message) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const html = message.html ?? `<div style="font-family:Arial,sans-serif;line-height:1.6"><p>${escapeHtml(message.text).replace(/\n/g,"<br>")}</p>${message.link ? `<p><a href="${escapeHtml(message.link)}">Continue to Boostora</a></p>` : ""}</div>`;
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST", signal: controller.signal,
          headers: { Authorization: `Bearer ${input.apiKey}`, "Content-Type": "application/json", ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}) },
          body: JSON.stringify({ from: input.from, to: [message.to], subject: message.subject, text: message.text, html, ...(input.replyTo ? { reply_to: input.replyTo } : {}) }),
        });
        const payload = await response.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
        if (!response.ok) throw new Error(`Resend ${response.status}: ${payload.message ?? payload.name ?? "request rejected"}`);
        if (!payload.id) throw new Error("Resend accepted the request but did not return an email ID.");
        return { accepted: true, providerMessageId: payload.id };
      } finally { clearTimeout(timeout); }
    },
  };
}
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]!)); }
