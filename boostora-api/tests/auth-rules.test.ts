import { describe, it, expect } from "vitest";
import { validatePassword, hashToken, generateToken, tokenUsable, issuedBeforePasswordChange, USERNAME_PATTERN } from "../src/lib/auth-rules";

describe("validatePassword", () => {
  it("accepts letters + numbers of 8+ chars", () => { expect(validatePassword("abcd1234")).toBeNull(); });
  it("rejects short, letter-only, number-only", () => {
    expect(validatePassword("ab1")).not.toBeNull(); expect(validatePassword("abcdefgh")).not.toBeNull(); expect(validatePassword("12345678")).not.toBeNull();
  });
  it("rejects more than 72 bytes (multibyte counted)", () => {
    expect(validatePassword("a1" + "x".repeat(70))).toBeNull(); expect(validatePassword("a1" + "x".repeat(71))).not.toBeNull();
    expect(validatePassword("a1" + "é".repeat(36))).not.toBeNull();
  });
});
describe("tokens", () => {
  it("hashes deterministically and generates unique 64-hex tokens", () => {
    const t = generateToken(); expect(t).toMatch(/^[0-9a-f]{64}$/); expect(hashToken(t)).toBe(hashToken(t)); expect(hashToken(t)).not.toBe(t); expect(generateToken()).not.toBe(t);
  });
  it("is usable only when unused and unexpired", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(tokenUsable({ usedAt: null, expiresAt: new Date("2026-01-01T00:00:01Z") }, now)).toBe(true);
    expect(tokenUsable({ usedAt: null, expiresAt: now }, now)).toBe(false);
    expect(tokenUsable({ usedAt: new Date(), expiresAt: new Date("2027-01-01") }, now)).toBe(false);
  });
});
describe("issuedBeforePasswordChange", () => {
  const changed = new Date("2026-01-01T00:00:10Z"); const sec = (d: string) => Math.floor(new Date(d).getTime() / 1000);
  it("invalidates older sessions only", () => {
    expect(issuedBeforePasswordChange(sec("2026-01-01T00:00:05Z"), changed)).toBe(true);
    expect(issuedBeforePasswordChange(sec("2026-01-01T00:00:10Z"), changed)).toBe(false);
    expect(issuedBeforePasswordChange(sec("2026-01-02T00:00:00Z"), changed)).toBe(false);
    expect(issuedBeforePasswordChange(1, null)).toBe(false);
    expect(issuedBeforePasswordChange(undefined, changed)).toBe(true);
  });
});
describe("username pattern", () => { it("3-24 of letters, digits, underscore", () => { expect(USERNAME_PATTERN.test("ada_o")).toBe(true); expect(USERNAME_PATTERN.test("ab")).toBe(false); expect(USERNAME_PATTERN.test("a b")).toBe(false); expect(USERNAME_PATTERN.test("x".repeat(25))).toBe(false); }); });
