import { describe, it, expect } from "vitest";
import { redactDetails } from "../src/lib/audit-redact";

describe("redactDetails", () => {
  it("masks secrets at any depth and keeps ordinary values", () => {
    const out = redactDetails({ amountKobo: 500000, reference: "BOW-1", password: "x", nested: { accessToken: "t", authorization: "Bearer a", note: "ok" }, list: [{ apiKey: "k", id: 3 }] });
    expect(out).toEqual({ amountKobo: 500000, reference: "BOW-1", password: "[redacted]", nested: { accessToken: "[redacted]", authorization: "[redacted]", note: "ok" }, list: [{ apiKey: "[redacted]", id: 3 }] });
  });
  it("masks full bank account numbers but keeps the last four digits", () => {
    expect(redactDetails({ accountNumber: "0123456789", accountNumberEnc: "abc", accountNumberLast4: "6789" })).toEqual({ accountNumber: "[redacted]", accountNumberEnc: "[redacted]", accountNumberLast4: "6789" });
  });
  it("leaves non-objects and dates alone, and stops at a safe depth", () => {
    const d = new Date(0);
    expect(redactDetails("text")).toBe("text");
    expect(redactDetails({ at: d })).toEqual({ at: d });
    let deep: any = { v: 1 }; for (let i = 0; i < 12; i++) deep = { n: deep };
    expect(JSON.stringify(redactDetails(deep))).toContain("[truncated]");
  });
  it("does not redact unrelated words that merely contain letters of a sensitive name", () => {
    expect(redactDetails({ passenger: "a", shipping: "b", status: "ACTIVE", pin: "1234", access_token: "t" })).toEqual({ passenger: "a", shipping: "b", status: "ACTIVE", pin: "[redacted]", access_token: "[redacted]" });
  });
});
