#!/usr/bin/env node
/**
 * Live smoke test for a RUNNING Boostora API (needs a real database behind it).
 *   API_URL=http://localhost:4000 node scripts/smoke.mjs
 * Optional, for role checks (accounts must already exist and be ACTIVE):
 *   SMOKE_EARNER="email:password"  SMOKE_ADVERTISER="email:password"  SMOKE_ADMIN="email:password"
 * It reads the route files, so it follows the code. It only reads data, except one contact-form message
 * and one failed login attempt. Exit code 1 if any check fails.
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src");
const read = f => readFileSync(join(SRC, f), "utf8");
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass++; else { fails.push(`${name} ${extra}`); console.log(`  FAIL ${name} ${extra}`); } };
const call = async (method, path, { cookie, token, body } = {}) => {
  const res = await fetch(BASE + path, { method, headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch { /* not json */ }
  return { status: res.status, json, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? null };
};

// ---- routes from source
const server = read("server.ts");
const imports = new Map();
for (const m of server.matchAll(/import \{([^}]*)\} from "\.\/routes\/([^"]+)"/g)) for (const n of m[1].split(",")) imports.set(n.trim().split(" as ").pop(), m[2]);
const routes = [];
for (const m of server.matchAll(/app\.use\("(\/api\/[^"]*)",\s*(\w+)\)/g)) {
  const f = imports.get(m[2]); if (!f) continue;
  for (const r of read(`routes/${f}.ts`).matchAll(/(\w+Router)\.(get|post|patch|put|delete)\(\s*"([^"]*)"/g))
    if (r[1] === m[2]) routes.push({ method: r[2].toUpperCase(), path: (r[3] === "/" ? m[1] : m[1] + r[3]).replace(/:\w+/g, "x") });
}
const PUBLIC = new Set(["GET /api/health", "GET /api/health/database", "POST /api/auth/register", "POST /api/auth/login", "GET /api/auth/username-available", "POST /api/auth/verify-email", "POST /api/auth/resend-verification", "POST /api/auth/forgot-password", "POST /api/auth/reset-password", "GET /api/referrals/validate/x", "GET /api/support/contact", "GET /api/support/faqs", "POST /api/support/contact-requests"]);

console.log(`Boostora smoke test → ${BASE}  (${routes.length} routes found in source)`);

console.log("1. Server and database");
const h = await call("GET", "/api/health"); ok("GET /api/health is 200", h.status === 200 && h.json?.success === true, `got ${h.status}`);
const hd = await call("GET", "/api/health/database"); ok("GET /api/health/database is 200", hd.status === 200, `got ${hd.status}. Is Postgres running and migrated?`);

console.log("2. Public endpoints");
ok("FAQs list", (await call("GET", "/api/support/faqs")).status === 200);
ok("Contact info", (await call("GET", "/api/support/contact")).status === 200);
ok("Username check", (await call("GET", "/api/auth/username-available?username=smoke_test_user")).status === 200);
ok("Contact form rejects an empty body", (await call("POST", "/api/support/contact-requests", { body: {} })).status === 400);
const bad = await call("POST", "/api/auth/login", { body: { identifier: "nobody@example.invalid", password: "WrongPass123!" } });
ok("Login with bad credentials is 401 INVALID_CREDENTIALS", bad.status === 401 && bad.json?.code === "INVALID_CREDENTIALS", `got ${bad.status} ${bad.json?.code}`);
ok("Register rejects an empty body", (await call("POST", "/api/auth/register", { body: {} })).status === 400);

console.log("3. Every other route refuses a request with no token");
for (const r of routes.filter(r => !PUBLIC.has(`${r.method} ${r.path}`))) {
  const res = await call(r.method, r.path);
  ok(`${r.method} ${r.path} → 401`, res.status === 401, `got ${res.status}`);
}
console.log("4. A forged token is refused");
ok("GET /api/wallet/summary with a junk token → 401", (await call("GET", "/api/wallet/summary", { token: "not.a.token" })).status === 401);

console.log("5. Role checks (only for the accounts you provided)");
const login = async (env) => { const v = process.env[env]; if (!v) return null; const [identifier, ...p] = v.split(":"); const r = await call("POST", "/api/auth/login", { body: { identifier, password: p.join(":") } }); ok(`${env} can sign in with an HttpOnly session cookie`, r.status === 200 && !!r.cookie, `got ${r.status} ${r.json?.code ?? ""}`); return r.cookie; };
const [earner, advertiser, admin] = [await login("SMOKE_EARNER"), await login("SMOKE_ADVERTISER"), await login("SMOKE_ADMIN")];
const status = async (m, p, t) => (await call(m, p, { cookie: t })).status;
if (earner) { ok("Earner: wallet summary 200", await status("GET", "/api/wallet/summary", earner) === 200); ok("Earner: task list 200", await status("GET", "/api/tasks", earner) === 200); ok("Earner: admin overview 403", await status("GET", "/api/admin/overview", earner) === 403); ok("Earner: advertiser campaigns refused", [403].includes(await status("GET", "/api/campaigns", earner))); }
if (advertiser) { ok("Advertiser: campaigns list 200", await status("GET", "/api/campaigns", advertiser) === 200); ok("Advertiser: admin overview 403", await status("GET", "/api/admin/overview", advertiser) === 403); }
if (admin) {
  ok("Admin: overview 200", await status("GET", "/api/admin/overview", admin) === 200);
  ok("Admin: users 200", await status("GET", "/api/admin/users", admin) === 200);
  ok("Admin: withdrawal queue 200", await status("GET", "/api/financial/admin/withdrawals?status=PENDING", admin) === 200);
  const ipDiagnostics = await call("GET", "/api/admin/diagnostics/client-ip", { token: admin });
  ok("Admin: client-IP diagnostics 200", ipDiagnostics.status === 200 && ipDiagnostics.json?.success === true && !!ipDiagnostics.json?.data);
  const manualDeposits = await call("GET", "/api/financial/admin/manual-deposits", { token: admin });
  ok("Admin: pending manual deposits 200", manualDeposits.status === 200 && manualDeposits.json?.success === true);
}
if (!earner && !advertiser && !admin) console.log("  (skipped: set SMOKE_EARNER / SMOKE_ADVERTISER / SMOKE_ADMIN to run these)");

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
