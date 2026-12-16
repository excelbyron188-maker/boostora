import { describe, it, expect } from "vitest";
import { createHmac } from "crypto";
import { verifyHmacSignature, checkPaymentMatchesOrder, depositCreditReference } from "../src/lib/payment-rules";
import { productionWarnings } from "../src/lib/prod-checks";

const secret = "whsec_test_secret";
const body = Buffer.from('{"event":"charge.success","data":{"reference":"BDP-1","amount":500000}}');
const sig = (b: Buffer, alg: "sha256" | "sha512" = "sha512") => createHmac(alg, secret).update(b).digest("hex");

describe("verifyHmacSignature", () => {
  it("accepts the correct signature over the exact raw bytes", () => {
    expect(verifyHmacSignature(body, sig(body), secret)).toBe(true);
    expect(verifyHmacSignature(body, sig(body, "sha256"), secret, "sha256")).toBe(true);
  });
  it("rejects a changed body, even by one byte or by re-formatting the JSON", () => {
    expect(verifyHmacSignature(Buffer.from(body.toString() + " "), sig(body), secret)).toBe(false);
    expect(verifyHmacSignature(Buffer.from(JSON.stringify(JSON.parse(body.toString()), null, 2)), sig(body), secret)).toBe(false);
  });
  it("rejects wrong secret, wrong algorithm, empty, short, non-hex and non-string signatures without throwing", () => {
    expect(verifyHmacSignature(body, sig(body), "other")).toBe(false);
    expect(verifyHmacSignature(body, sig(body, "sha256"), secret)).toBe(false);
    expect(verifyHmacSignature(body, "", secret)).toBe(false);
    expect(verifyHmacSignature(body, "abcd", secret)).toBe(false);
    expect(verifyHmacSignature(body, "zz" + sig(body).slice(2), secret)).toBe(false);
    expect(verifyHmacSignature(body, undefined as unknown as string, secret)).toBe(false);
    expect(verifyHmacSignature(body, sig(body), "")).toBe(false);
  });
});

describe("checkPaymentMatchesOrder", () => {
  const expected = { reference: "BDP-1", amountKobo: 500000, currency: "NGN" as const };
  const good = { reference: "BDP-1", amountKobo: 500000, currency: "NGN", paid: true };
  it("accepts an exact, paid match", () => { expect(checkPaymentMatchesOrder(expected, good)).toEqual({ ok: true }); });
  it("rejects unpaid, wrong reference, wrong currency and any different amount", () => {
    expect(checkPaymentMatchesOrder(expected, { ...good, paid: false })).toEqual({ ok: false, reason: "NOT_PAID" });
    expect(checkPaymentMatchesOrder(expected, { ...good, reference: "BDP-2" })).toEqual({ ok: false, reason: "REFERENCE_MISMATCH" });
    expect(checkPaymentMatchesOrder(expected, { ...good, currency: "USD" })).toEqual({ ok: false, reason: "CURRENCY_MISMATCH" });
    expect(checkPaymentMatchesOrder(expected, { ...good, amountKobo: 499999 })).toEqual({ ok: false, reason: "AMOUNT_MISMATCH" });
    expect(checkPaymentMatchesOrder(expected, { ...good, amountKobo: 500001 })).toEqual({ ok: false, reason: "AMOUNT_MISMATCH" });
  });
  it("rejects non-integer, zero, negative and unsafe amounts", () => {
    for (const a of [0, -5, 1.5, NaN, Infinity, 2 ** 60]) {
      expect(checkPaymentMatchesOrder(expected, { ...good, amountKobo: a })).toEqual({ ok: false, reason: "INVALID_AMOUNT" });
      expect(checkPaymentMatchesOrder({ ...expected, amountKobo: a }, good)).toEqual({ ok: false, reason: "INVALID_AMOUNT" });
    }
  });
});

describe("depositCreditReference", () => {
  it("is stable for the same event, so a repeated webhook hits the unique reference", () => {
    expect(depositCreditReference("acme", "evt_123")).toBe(depositCreditReference("acme", "evt_123"));
    expect(depositCreditReference("acme", "evt_123")).toBe("DEP-acme-evt_123");
    expect(depositCreditReference("acme", "evt_124")).not.toBe(depositCreditReference("acme", "evt_123"));
  });
  it("strips unsafe characters and refuses empty input", () => {
    expect(depositCreditReference("ac me", "e/v?t=1;--")).toBe("DEP-acme-evt1--");
    expect(() => depositCreditReference("", "x")).toThrow();
    expect(() => depositCreditReference("acme", "///")).toThrow();
  });
});

describe("productionWarnings", () => {
  it("warns only in production, and only while no real email provider is active", () => {
    expect(productionWarnings({ NODE_ENV: "development", EMAIL_PROVIDER: "console" })).toEqual([]);
    expect(productionWarnings({ NODE_ENV: "production", EMAIL_PROVIDER: "console" }).length).toBe(1);
    expect(productionWarnings({ NODE_ENV: "production", EMAIL_PROVIDER: "none" }).length).toBe(1);
  });
});
