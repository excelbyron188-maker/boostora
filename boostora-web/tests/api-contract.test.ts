import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static contract check between the web app and the API source: every call the frontend makes
 * (method + path) must exist as a route in boostora-api. Catches renamed or mistyped endpoints
 * without needing a running server. It does not check request or response bodies.
 */
const ROOT = join(__dirname, "../..");
const API = join(ROOT, "boostora-api/src");
const WEB = join(ROOT, "boostora-web/src");
const walk = (d: string): string[] => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const read = (f: string) => readFileSync(f, "utf8");
const generic = (p: string) => p.replace(/:\w+/g, ":p");

function backendRoutes() {
  const server = read(join(API, "server.ts"));
  const imports = new Map<string, string>();
  for (const m of server.matchAll(/import \{([^}]*)\} from "\.\/routes\/([^"]+)"/g)) for (const n of m[1].split(",")) imports.set(n.trim().split(" as ").pop()!, m[2]);
  const out = new Set<string>();
  for (const m of server.matchAll(/app\.use\("(\/api\/[^"]*)",\s*(\w+)\)/g)) {
    const file = imports.get(m[2]); if (!file) continue;
    for (const r of read(join(API, "routes", `${file}.ts`)).matchAll(/(\w+Router)\.(get|post|patch|put|delete)\(\s*"([^"]*)"/g)) {
      if (r[1] !== m[2]) continue;
      out.add(`${r[2].toUpperCase()} ${generic(r[3] === "/" ? m[1] : m[1] + r[3])}`);
    }
  }
  return out;
}

function frontendCalls() {
  const consts = new Map<string, string>();
  const files = walk(WEB).filter(f => /\.tsx?$/.test(f));
  for (const f of files) for (const m of read(f).matchAll(/const (\w+) = "(\/api\/[^"]*)"/g)) consts.set(m[1], m[2]);
  const calls: { key: string; where: string }[] = [];
  for (const f of files) read(f).split("\n").forEach((line, i) => {
    const l = line.replace(/\$\{(\w+)\}(?=\/)/g, (s, n) => consts.get(n) ?? s);
    for (const m of l.matchAll(/[`"'](\/api\/[^`"'?]*)/g)) {
      if (/const \w+ = "/.test(l)) continue; // prefix constant, not a call
      const meth = l.match(/method:\s*"(\w+)"|send(?:<[^>]*>)?\("(\w+)"/);
      const method = /apiUpload/.test(l) ? "POST" : (meth?.[1] ?? meth?.[2] ?? "GET");
      calls.push({ key: `${method} ${generic(m[1].replace(/\$\{[^}]*\}/g, ":p").replace(/\/$/, ""))}`, where: `${f.replace(WEB, "")}:${i + 1}` });
    }
  });
  return calls;
}

describe("web ↔ API contract", () => {
  const routes = backendRoutes();
  const calls = frontendCalls();
  it("finds routes and calls (guards against a broken parser)", () => { expect(routes.size).toBeGreaterThan(100); expect(calls.length).toBeGreaterThan(80); });
  it("every frontend API call matches an API route", () => {
    expect(calls.filter(c => !routes.has(c.key)).map(c => `${c.key}  (${c.where})`)).toEqual([]);
  });
});
