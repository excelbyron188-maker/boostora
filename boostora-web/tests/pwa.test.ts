import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

type Handler = (e: any) => void;
/** Runs the real public/sw.js against a fake worker scope and fake cache, so what it caches and answers can be checked. */
function loadWorker(opts: { online: boolean }) {
  const handlers: Record<string, Handler> = {};
  const store = new Map<string, Map<string, string>>();
  const cacheCalls: string[] = [];
  const caches = {
    async open(name: string) {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name)!;
      return {
        async addAll(urls: string[]) { urls.forEach(u => { cacheCalls.push("addAll:" + u); m.set(u, "cached:" + u); }); },
        async put(k: string) { cacheCalls.push("put:" + k); },
        async match(u: string) { return m.has(u) ? { body: m.get(u) } : undefined; },
      };
    },
    async keys() { return [...store.keys()]; },
    async delete(k: string) { return store.delete(k); },
  };
  const fetchCalls: string[] = [];
  const scope: any = {
    addEventListener: (t: string, h: Handler) => { handlers[t] = h; },
    skipWaiting: () => undefined, clients: { claim: async () => undefined }, caches,
    fetch: async (r: any) => { fetchCalls.push(r.url); if (!opts.online) throw new Error("offline"); return { body: "network:" + r.url }; },
    Response: { error: () => ({ body: "error" }) },
  };
  scope.self = scope;
  vm.runInNewContext(read("public/sw.js"), scope);
  const respond = async (req: any) => {
    let p: Promise<any> | undefined; let called = false;
    handlers.fetch({ request: req, respondWith: (x: Promise<any>) => { called = true; p = x; } });
    return called ? await p : "UNHANDLED";
  };
  const install = async () => { let p: Promise<any> = Promise.resolve(); handlers.install({ waitUntil: (x: Promise<any>) => { p = x; } }); await p; };
  return { respond, install, cacheCalls, fetchCalls, store };
}

describe("service worker", () => {
  it("precaches only the static offline files", async () => {
    const w = loadWorker({ online: true }); await w.install();
    expect(w.cacheCalls).toEqual(["addAll:/offline.html", "addAll:/offline.js", "addAll:/icons/icon-192.png"]);
  });
  it("ignores everything except page navigations (API calls, scripts, images, form posts)", async () => {
    const w = loadWorker({ online: true }); await w.install();
    for (const mode of ["cors", "no-cors", "same-origin"]) expect(await w.respond({ mode, url: "https://api.example.com/wallet" })).toBe("UNHANDLED");
    expect(w.fetchCalls).toEqual([]);
  });
  it("passes online navigations to the network and stores nothing", async () => {
    const w = loadWorker({ online: true }); await w.install();
    const r = await w.respond({ mode: "navigate", url: "https://boostora.test/earner/wallet" });
    expect(r.body).toBe("network:https://boostora.test/earner/wallet");
    expect(w.cacheCalls.filter(c => c.startsWith("put:"))).toEqual([]);
  });
  it("shows the offline page when a navigation fails, never an old copy of the page", async () => {
    const w = loadWorker({ online: false }); await w.install();
    const r = await w.respond({ mode: "navigate", url: "https://boostora.test/earner/wallet" });
    expect(r.body).toBe("cached:/offline.html");
    expect([...w.store.get("boostora-offline-v1")!.keys()].some(k => k.includes("wallet"))).toBe(false);
  });
  it("source never writes to a cache except the offline list", () => {
    // Comments are removed first so only executable code is checked.
    const src = read("public/sw.js").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/\.put\(/);
    expect(src).not.toMatch(/localStorage|sessionStorage|Authorization|token/i);
  });
});

describe("manifest and assets", () => {
  it("manifest is standalone, same-origin and points at icons that exist", () => {
    const m = read("src/app/manifest.ts");
    expect(m).toContain('display: "standalone"');
    expect(m).toContain('scope: "/"');
    for (const src of m.match(/\/icons\/[a-z0-9-]+\.png/g) ?? []) expect(existsSync(join(ROOT, "public", src))).toBe(true);
    expect(m).toContain('purpose: "maskable"');
  });
  it("offline page has no account data and no inline script", () => {
    const h = read("public/offline.html");
    expect(h).not.toMatch(/balance|₦|token|email/i);
    expect(h).not.toMatch(/<script>[^<]/);
  });
  it("service worker is registered in production only and sw.js is never cached by the browser", () => {
    expect(read("src/components/pwa-register.tsx")).toContain('process.env.NODE_ENV !== "production"');
    expect(read("next.config.mjs")).toContain('source: "/sw.js"');
  });
});
