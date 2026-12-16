import { afterEach, describe, expect, it, vi } from "vitest";
import { createResendEmailProvider } from "../src/integrations/providers/resend-email";

afterEach(() => vi.unstubAllGlobals());

describe("Resend email adapter", () => {
  it("sends server-side credentials and returns provider message id", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "re_test_123" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const provider = createResendEmailProvider({ apiKey: "re_secret", from: "Boostora <mail@example.com>", replyTo: "help@example.com" });
    const result = await provider.send({ to: "user@example.com", subject: "Welcome", text: "Hello", html: "<p>Hello</p>", idempotencyKey: "boostora-email-123" });
    expect(result).toEqual({ accepted: true, providerMessageId: "re_test_123" });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, request] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((request.headers as Record<string, string>).Authorization).toBe("Bearer re_secret");
    expect((request.headers as Record<string, string>)["Idempotency-Key"]).toBe("boostora-email-123");
    expect(JSON.parse(String(request.body))).toMatchObject({ to: ["user@example.com"], reply_to: "help@example.com" });
  });
  it("does not report provider rejection as accepted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 })));
    const provider = createResendEmailProvider({ apiKey: "re_secret", from: "mail@example.com" });
    await expect(provider.send({ to: "user@example.com", subject: "Test", text: "Test" })).rejects.toThrow("Resend 403");
  });
});
