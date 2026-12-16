import { describe, expect, it } from "vitest";
import { emailLimitKey, loginRequiresCaptcha, sanitiseContactName } from "../src/lib/abuse-rules";

describe("abuse rules", () => {
  it("hashes and normalises per-email limiter keys", () => {
    const a = emailLimitKey("reset", " Ada@Example.com ");
    expect(a).toBe(emailLimitKey("reset", "ada@example.com"));
    expect(a).not.toContain("ada@example.com");
    expect(a).not.toBe(emailLimitKey("verification", "ada@example.com"));
  });
  it("strips control characters and newlines from contact names and caps length", () => {
    expect(sanitiseContactName(" Ada\r\n  Lovelace\u0000 ")).toBe("Ada Lovelace");
    expect(sanitiseContactName("x".repeat(100))).toHaveLength(80);
  });
  it("requires CAPTCHA at the account failure ceiling", () => {
    expect(loginRequiresCaptcha(49)).toBe(false);
    expect(loginRequiresCaptcha(50)).toBe(true);
  });
});
