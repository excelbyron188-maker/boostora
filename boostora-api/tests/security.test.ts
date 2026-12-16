import { describe, expect, it } from "vitest";
import { createFailureTracker, loginKey } from "../src/lib/login-throttle";
import { productionProblems, productionWarnings } from "../src/lib/prod-checks";

describe("failed-login tracker", () => {
  it("blocks after the limit and releases after the window", () => {
    let t = 0; const tr = createFailureTracker(3, 1000, () => t);
    for (let i = 0; i < 2; i++) tr.recordFailure("a");
    expect(tr.isBlocked("a").blocked).toBe(false);
    tr.recordFailure("a");
    const b = tr.isBlocked("a"); expect(b.blocked).toBe(true); expect(b.retryAfterSec).toBe(1);
    t = 1001; expect(tr.isBlocked("a").blocked).toBe(false);
  });
  it("is per account and clears on success", () => {
    const tr = createFailureTracker(2, 1000, () => 0);
    tr.recordFailure("a"); tr.recordFailure("a");
    expect(tr.isBlocked("a").blocked).toBe(true); expect(tr.isBlocked("b").blocked).toBe(false);
    tr.clear("a"); expect(tr.isBlocked("a").blocked).toBe(false);
  });
  it("does not grow without bound", () => {
    const tr = createFailureTracker(1, 10_000, () => 0, 3);
    for (const k of ["a", "b", "c", "d", "e"]) tr.recordFailure(k);
    expect(["a", "b", "c", "d", "e"].filter(k => tr.isBlocked(k).blocked)).toHaveLength(3);
  });
  it("treats email and username case-insensitively", () => expect(loginKey("  Ada@Example.com ")).toBe("ada@example.com"));
});

describe("production configuration checks", () => {
  const good = { NODE_ENV: "production", RUN_JOBS_IN_API: false, FRONTEND_ORIGIN: "https://app.boostora.example", API_URL: "https://api.boostora.example", ADMIN_2FA_REQUIRED: true, BANK_ENCRYPTION_KEY: "3f9a1c7e5b2d48a6907c1e4b8d3f2a65c0b9e7d1a4f6283b5c7e9d0a1b2c3d4e", DATABASE_URL: "postgresql://boostora:Zq8!x2Lm@db:5432/boostora", TURNSTILE_SECRET_KEY: "turnstile-test-secret" };
  it("accepts a sound configuration", () => expect(productionProblems(good)).toEqual([]));
  it("requires the Turnstile secret in production", () => expect(productionProblems({ ...good, TURNSTILE_SECRET_KEY: "" })).toEqual(expect.arrayContaining([expect.stringContaining("TURNSTILE_SECRET_KEY is required")])))
  it("ignores development", () => expect(productionProblems({ ...good, NODE_ENV: "development" })).toEqual([]));
  it("rejects placeholders and http", () => {
    expect(productionProblems({ ...good, FRONTEND_ORIGIN: "http://app.boostora.example" }).some(problem => problem.includes("FRONTEND_ORIGIN"))).toBe(true);
    expect(productionProblems({ ...good, BANK_ENCRYPTION_KEY: "0".repeat(64) }).some(problem => problem.includes("BANK_ENCRYPTION_KEY"))).toBe(true);
    expect(productionProblems({ ...good, DATABASE_URL: "postgresql://postgres:password@localhost:5432/boostora" }).some(problem => problem.includes("DATABASE_URL"))).toBe(true);
  });
  it("requires the same public-suffix-aware registrable domain and custom domains", () => {
    expect(productionProblems({ ...good, API_URL: "https://api.other.example" }).some(problem => problem.includes("same registrable domain"))).toBe(true);
    expect(productionProblems({ ...good, FRONTEND_ORIGIN: "https://app.example.co.uk", API_URL: "https://api.example.co.uk" })).toEqual([]);
    expect(productionProblems({ ...good, FRONTEND_ORIGIN: "https://boostora.onrender.com", API_URL: "https://api.boostora.onrender.com" }).some(problem => problem.includes("custom domain"))).toBe(true);
    expect(productionProblems({ ...good, FRONTEND_ORIGIN: "https://a.github.io", API_URL: "https://b.github.io" }).some(problem => problem.includes("same registrable domain"))).toBe(true);
  });
  it("requires production background jobs to stay in the worker", () => {
    expect(productionProblems({ ...good, RUN_JOBS_IN_API: true })).toEqual(expect.arrayContaining([expect.stringContaining("RUN_JOBS_IN_API must be false")]));
  });
  it("refuses production startup with admin 2FA disabled unless the explicit emergency override is enabled", () => {
    expect(productionProblems({ ...good, ADMIN_2FA_REQUIRED: false })).toEqual(expect.arrayContaining([expect.stringContaining("ADMIN_2FA_REQUIRED must be true")]));
    expect(productionProblems({ ...good, ADMIN_2FA_REQUIRED: false, ALLOW_ADMIN_WITHOUT_2FA: true })).toEqual([]);
    expect(productionWarnings({ NODE_ENV: "production", EMAIL_PROVIDER: "resend", ADMIN_2FA_REQUIRED: false, ALLOW_ADMIN_WITHOUT_2FA: true })).toEqual(expect.arrayContaining([expect.stringContaining("EMERGENCY OVERRIDE")]));
  });
});
