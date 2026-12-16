import { describe, expect, it } from "vitest";
import { createFailureTracker, loginIpKeyFor, accountCeilingKey, adminTwoFactorKey } from "../src/lib/login-throttle";
import { loginRequiresCaptcha } from "../src/lib/abuse-rules";

const user = { id: "u1" };
describe("failed-login throttling", () => {
  it("blocks an attacker IP without locking the owner out from another IP", () => {
    const t = createFailureTracker(10, 15 * 60_000, () => 0);
    const attacker = loginIpKeyFor(user, "ada", "203.0.113.1");
    const owner = loginIpKeyFor(user, "ada@example.com", "203.0.113.2");
    for (let i = 0; i < 10; i++) t.recordFailure(attacker);
    expect(t.isBlocked(attacker).blocked).toBe(true);
    expect(t.isBlocked(owner).blocked).toBe(false);
  });
  it("a successful login clears only the matching identifier/IP counter", () => {
    const t = createFailureTracker(10, 15 * 60_000, () => 0);
    const key = loginIpKeyFor(user, "ada", "203.0.113.2");
    t.recordFailure(key); t.recordFailure(key); t.clear(key);
    expect(t.isBlocked(key).blocked).toBe(false);
  });
  it("uses an account-level ceiling to require CAPTCHA, not to hard-lock the owner", () => {
    const t = createFailureTracker(50, 60 * 60_000, () => 0);
    const accountKey = accountCeilingKey(user.id);
    for (let i = 0; i < 50; i++) t.recordFailure(accountKey);
    expect(loginRequiresCaptcha(49)).toBe(false);
    expect(loginRequiresCaptcha(50)).toBe(true);
    const ownerFromCleanIp = loginIpKeyFor(user, "ada", "203.0.113.9");
    expect(t.isBlocked(ownerFromCleanIp).blocked).toBe(false); // account ceiling requires CAPTCHA, not a hard lock
  });
  it("normalises IP-scoped keys consistently across username and email", () => {
    expect(loginIpKeyFor(user, "Ada", "203.0.113.2")).toBe(loginIpKeyFor(user, "ADA@example.com", "203.0.113.2"));
  });
  it("scopes administrator second-factor failures by administrator and IP", () => {
    expect(adminTwoFactorKey("admin-1", "203.0.113.1")).not.toBe(adminTwoFactorKey("admin-1", "203.0.113.2"));
    expect(adminTwoFactorKey("admin-1", "203.0.113.1")).not.toBe(adminTwoFactorKey("admin-2", "203.0.113.1"));
  });
});
