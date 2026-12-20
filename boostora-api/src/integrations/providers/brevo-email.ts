import type { EmailProvider } from "../contracts";

/** Brevo transactional email REST adapter. Credentials remain server-side. */
export function createBrevoEmailProvider(input: { apiKey: string; from: string; replyTo?: string }): EmailProvider {
  const senderMatch = /^(.*?)\s*<([^<>]+)>$/.exec(input.from.trim());
  const senderEmail = senderMatch?.[2]?.trim() ?? input.from.trim();
  const senderName = senderMatch?.[1]?.trim().replace(/^"|"$/g, "") || "Boostora";
  return {
    name: "brevo",
    async send(message) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12_000);
      try {
        const htmlContent = message.html ?? `<div style="font-family:Arial,sans-serif;line-height:1.6"><p>${escapeHtml(message.text).replace(/\n/g, "<br>")}</p>${message.link ? `<p><a href="${escapeHtml(message.link)}">Continue to Boostora</a></p>` : ""}</div>`;
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          signal: controller.signal,
          headers: { "api-key": input.apiKey, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            sender: { name: senderName, email: senderEmail },
            to: [{ email: message.to }],
            subject: message.subject,
            textContent: message.text,
            htmlContent,
            ...(input.replyTo ? { replyTo: { email: input.replyTo } } : {}),
            ...(message.idempotencyKey ? { headers: { "X-Mailin-custom": message.idempotencyKey } } : {}),
          }),
        });
        const payload = await response.json().catch(() => ({})) as { messageId?: string; message?: string; code?: string };
        if (!response.ok) throw new Error(`Brevo ${response.status}: ${payload.message ?? payload.code ?? "request rejected"}`);
        if (!payload.messageId) throw new Error("Brevo accepted the request but did not return a message ID.");
        return { accepted: true, providerMessageId: payload.messageId };
      } finally { clearTimeout(timeout); }
    },
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
