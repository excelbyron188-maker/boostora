import { describe, expect, it } from "vitest";
import { decryptWithKey, encryptWithKey } from "../src/lib/crypto";

const key = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const otherKey = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

describe("bank-account encryption at rest", () => {
  it("round-trips an account number using versioned AES-256-GCM ciphertext", () => {
    const encrypted = encryptWithKey("0123456789", key);
    expect(encrypted).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    expect(encrypted).not.toContain("0123456789");
    expect(decryptWithKey(encrypted, key)).toBe("0123456789");
  });

  it("uses a fresh IV for each encryption", () => {
    expect(encryptWithKey("0123456789", key)).not.toBe(encryptWithKey("0123456789", key));
  });

  it("rejects modified ciphertext, a wrong key and unsupported formats", () => {
    const encrypted = encryptWithKey("0123456789", key);
    const parts = encrypted.split(":");
    parts[3] = `${parts[3][0] === "0" ? "1" : "0"}${parts[3].slice(1)}`;
    expect(() => decryptWithKey(parts.join(":"), key)).toThrow();
    expect(() => decryptWithKey(encrypted, otherKey)).toThrow();
    expect(() => decryptWithKey("legacy:plaintext", key)).toThrow("Unsupported ciphertext format.");
  });

  it("rejects keys that are not exactly 32 bytes", () => {
    expect(() => encryptWithKey("0123456789", "abcd")).toThrow("Encryption key must be 32 bytes.");
  });
});
