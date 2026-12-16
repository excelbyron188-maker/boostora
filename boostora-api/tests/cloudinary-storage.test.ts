import { describe, expect, it } from "vitest";
import { createCloudinaryStorage } from "../src/integrations/providers/cloudinary-storage";
import { signCloudinaryParams } from "../src/lib/storage-rules";

const KEY = "3fa9c1d2e4b5a69788a1b2c3d4e5f607.png";
const cfg = { cloudName: "demo-cloud", apiKey: "123456", apiSecret: "top-secret-value", folder: "boostora/proofs" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Call = { url: string; init?: RequestInit };
function setup(reply: (c: Call) => Response) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => { const c = { url: String(url), init }; calls.push(c); return reply(c); }) as typeof fetch;
  return { calls, storage: createCloudinaryStorage(cfg, { fetchFn, now: () => 1_700_000_000_000 }) };
}

describe("Cloudinary storage (Stage 42)", () => {
  it("uploads privately, shrunk, with a valid signature that never carries the secret", async () => {
    const { calls, storage } = setup(() => json({ public_id: "boostora/proofs/3fa9c1d2e4b5a69788a1b2c3d4e5f607" }));
    const out = await storage.put({ key: KEY, bytes: Buffer.from([1, 2, 3]), mimeType: "image/png" });
    expect(out.ref).toBe("boostora/proofs/3fa9c1d2e4b5a69788a1b2c3d4e5f607");
    expect(calls[0].url).toBe("https://api.cloudinary.com/v1_1/demo-cloud/image/authenticated/upload");
    const form = calls[0].init!.body as FormData;
    expect(form.get("type")).toBeNull();
    expect(form.get("public_id")).toBe("boostora/proofs/3fa9c1d2e4b5a69788a1b2c3d4e5f607");
    expect(String(form.get("transformation"))).toContain("c_limit");
    expect(form.get("api_key")).toBe("123456");
    expect(form.get("timestamp")).toBe("1700000000");
    const expected = signCloudinaryParams({ public_id: String(form.get("public_id")), timestamp: 1700000000, transformation: String(form.get("transformation")) }, cfg.apiSecret);
    expect(form.get("signature")).toBe(expected);
    expect([...form.values()].some(v => typeof v === "string" && v.includes(cfg.apiSecret))).toBe(false);
  });
  it("turns an upload error into a readable failure without leaking the secret", async () => {
    const { storage } = setup(() => json({ error: { message: "Invalid Signature" } }, 401));
    let msg = "";
    try { await storage.put({ key: KEY, bytes: Buffer.from([1]), mimeType: "image/png" }); } catch (e) { msg = (e as Error).message; }
    expect(msg).toContain("401");
    expect(msg).toContain("Invalid Signature");
    expect(msg).not.toContain(cfg.apiSecret);
  });
  it("reads through a signed download request and treats 404 as missing", async () => {
    const ok = setup(() => new Response(new Uint8Array([9, 8, 7]), { status: 200 }));
    const bytes = await ok.storage.read({ key: KEY, ref: null, mimeType: "image/png" });
    expect(Array.from(bytes!)).toEqual([9, 8, 7]);
    const u = new URL(ok.calls[0].url);
    expect(u.pathname).toBe("/v1_1/demo-cloud/image/download");
    expect(u.searchParams.get("type")).toBe("authenticated");
    expect(u.searchParams.get("format")).toBe("png");
    expect(u.searchParams.get("public_id")).toBe("boostora/proofs/3fa9c1d2e4b5a69788a1b2c3d4e5f607");
    expect(u.searchParams.get("signature")).toBe(signCloudinaryParams({ format: "png", public_id: u.searchParams.get("public_id"), timestamp: 1700000000, type: "authenticated" }, cfg.apiSecret));
    expect(u.search).not.toContain(cfg.apiSecret);
    const gone = setup(() => json({ error: { message: "Resource not found" } }, 404));
    expect(await gone.storage.read({ key: KEY, ref: null, mimeType: "image/png" })).toBeNull();
    const down = setup(() => json({ error: { message: "boom" } }, 500));
    let failed = false;
    try { await down.storage.read({ key: KEY, ref: null, mimeType: "image/png" }); } catch { failed = true; }
    expect(failed).toBe(true); // a storage outage is an error, never "file missing"
  });
  it("deletes with cache invalidation, and a file that is already gone is not an error", async () => {
    const ok = setup(() => json({ result: "ok" }));
    await ok.storage.remove({ key: KEY, ref: "boostora/proofs/abc" });
    const body = ok.calls[0].init!.body as URLSearchParams;
    expect(ok.calls[0].url).toBe("https://api.cloudinary.com/v1_1/demo-cloud/image/authenticated/destroy");
    expect(body.get("public_id")).toBe("boostora/proofs/abc");
    expect(body.get("invalidate")).toBe("true");
    expect(body.get("type")).toBeNull();
    expect(body.get("signature")).toBe(signCloudinaryParams({ invalidate: "true", public_id: "boostora/proofs/abc", timestamp: 1700000000 }, cfg.apiSecret));
    await setup(() => json({ result: "not found" })).storage.remove({ key: KEY, ref: null });
    let failed = false;
    try { await setup(() => json({ result: "error" })).storage.remove({ key: KEY, ref: null }); } catch { failed = true; }
    expect(failed).toBe(true);
    failed = false;
    try { await setup(() => json({ error: { message: "x" } }, 500)).storage.remove({ key: KEY, ref: null }); } catch { failed = true; }
    expect(failed).toBe(true); // a failed delete must surface so the cleanup job retries it
  });
});
