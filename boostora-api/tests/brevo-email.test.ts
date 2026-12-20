import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrevoEmailProvider } from "../src/integrations/providers/brevo-email";

afterEach(() => vi.unstubAllGlobals());

describe("Brevo email adapter", () => {
  it("sends transactional email using the server-side API key", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: "<brevo-test-123>" }), { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    const provider = createBrevoEmailProvider({ apiKey: "xkeysib_secret", from: "Boostora <mail@example.com>", replyTo: "help@example.com" });
    const result = await provider.send({ to: "user@example.com", subject: "Welcome", text: "Hello", html: "<p>Hello</p>" });
    expect(result).toEqual({ accepted: true, providerMessageId: "<brevo-test-123>" });
    const [url, request] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((request.headers as Record<string, string>)["api-key"]).toBe("xkeysib_secret");
    expect(JSON.parse(String(request.body))).toMatchObject({
      sender: { name: "Boostora", email: "mail@example.com" },
      to: [{ email: "user@example.com" }],
      replyTo: { email: "help@example.com" },
    });
  });

  it("surfaces quota and provider errors so the outbox can decide whether to fail over", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "Daily quota exceeded" }), { status: 429 })));
    const provider = createBrevoEmailProvider({ apiKey: "xkeysib_secret", from: "mail@example.com" });
    await expect(provider.send({ to: "user@example.com", subject: "Test", text: "Test" })).rejects.toThrow("Brevo 429");
  });
});
