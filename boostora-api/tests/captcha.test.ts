import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../src/config/env", () => ({ env: { TURNSTILE_SECRET_KEY: "test-secret", NODE_ENV: "test" } }));
import { createCaptchaVerifier } from "../src/lib/captcha";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
describe("Cloudflare Turnstile verification", () => {
  it("accepts a successful provider response", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    const verify = createCaptchaVerifier("secret", "production", fetcher as typeof fetch);
    expect(await verify("token", "203.0.113.1")).toBe(true);
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("rejects a failed or unsuccessful provider response", async () => {
    const verifyHttp = createCaptchaVerifier("secret", "production", vi.fn().mockResolvedValue(new Response("{}", { status: 403 })) as typeof fetch);
    const verifyBody = createCaptchaVerifier("secret", "production", vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false }), { status: 200 })) as typeof fetch);
    expect(await verifyHttp("token")).toBe(false);
    expect(await verifyBody("token")).toBe(false);
  });
  it("rejects a missing token when a secret is configured", async () => {
    const verify = createCaptchaVerifier("secret", "production", vi.fn() as typeof fetch);
    expect(await verify(undefined)).toBe(false);
  });
  it("aborts and rejects a provider request that times out", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    }));
    const verify = createCaptchaVerifier("secret", "production", fetcher as typeof fetch);
    const result = verify("token");
    await vi.advanceTimersByTimeAsync(5_001);
    await expect(result).resolves.toBe(false);
  });
  it("skips only in development when no secret is configured", async () => {
    expect(await createCaptchaVerifier("", "development")(undefined)).toBe(true);
    expect(await createCaptchaVerifier("", "production")(undefined)).toBe(false);
  });
});
