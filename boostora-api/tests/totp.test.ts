import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, verifyTotp } from "../src/lib/totp";

describe("TOTP primitives", () => {
  it("round-trips Base32 secrets", () => {
    const bytes = Buffer.from("Boostora security", "utf8");
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
  });
  it("verifies a six-digit RFC 6238 compatible code within a one-step clock window", () => {
    // Fixed secret and time make the test deterministic.
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(verifyTotp(secret, "287082", 59_000)).toBe(1);
    expect(verifyTotp(secret, "000000", 59_000)).toBeNull();
    expect(verifyTotp(secret, "28708", 59_000)).toBeNull();
  });
});
