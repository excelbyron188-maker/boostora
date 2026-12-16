import { describe, expect, it } from "vitest";
import { MAX_ACTIVE_API_KEYS, SAFE_ID, extractApiKey, generateApiKey, hashApiKey, looksLikeApiKey } from "../src/lib/api-keys";

describe("api keys (Stage 41)", () => {
  it("generates a well-formed, unique key and stores only a hash", () => {
    const a = generateApiKey(), b = generateApiKey();
    expect(looksLikeApiKey(a.key)).toBe(true);
    expect(a.key).not.toBe(b.key);
    expect(a.keyHash).toBe(hashApiKey(a.key));
    expect(a.keyHash).not.toContain(a.key);
    expect(a.keyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(a.key.startsWith(a.prefix)).toBe(true);
    expect(a.prefix.length).toBe(10);
  });
  it("hashing is deterministic and key-specific", () => {
    const a = generateApiKey();
    expect(hashApiKey(a.key)).toBe(hashApiKey(a.key));
    expect(hashApiKey(a.key)).not.toBe(hashApiKey(a.key + "x"));
  });
  it("reads a key only from a Bearer header in the right shape", () => {
    const { key } = generateApiKey();
    expect(extractApiKey(`Bearer ${key}`)).toBe(key);
    expect(extractApiKey(key)).toBeNull();
    expect(extractApiKey(undefined)).toBeNull();
    expect(extractApiKey("Bearer eyJhbGciOiJIUzI1NiJ9.sign-in.token")).toBeNull();
    expect(extractApiKey("Bearer bst_short")).toBeNull();
    expect(extractApiKey(`Bearer ${key}extra`)).toBeNull();
  });
  it("allows only plain ids inside internal URLs", () => {
    expect(SAFE_ID.test("clx9abc_DEF-12")).toBe(true);
    for (const bad of ["", "../admin", "a/b", "a?x=1", "a b", "a#b", "%2e%2e", "x".repeat(41)]) expect(SAFE_ID.test(bad)).toBe(false);
  });
  it("limits active keys", () => { expect(MAX_ACTIVE_API_KEYS).toBe(5); });
});
