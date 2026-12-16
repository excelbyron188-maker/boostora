import { createHmac, timingSafeEqual } from "crypto";

/**
 * Provider-neutral building blocks for the day a payment provider is approved (Stage 40).
 * NOTHING in the running API imports this file yet: payments stay disabled (PAYMENT_PROVIDER=none) and deposits stay admin-confirmed.
 * Pure functions, no database, no network, so they can be tested without any provider account.
 */

/**
 * Checks a webhook signature against the EXACT raw request bytes (never a re-serialised JSON body).
 * `signature` is the hex digest the provider sent. Comparison is constant-time. Any malformed input returns false.
 */
export function verifyHmacSignature(rawBody: Buffer, signature: string, secret: string, algorithm: "sha256" | "sha512" = "sha512"): boolean {
  if (!Buffer.isBuffer(rawBody) || !secret || typeof signature !== "string" || !/^[a-f0-9]+$/i.test(signature)) return false;
  const expected = createHmac(algorithm, secret).update(rawBody).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type ExpectedPayment = { reference: string; amountKobo: number; currency: "NGN" };
export type ReportedPayment = { reference: string; amountKobo: number; currency: string; paid: boolean };
export type PaymentCheck = { ok: true } | { ok: false; reason: "NOT_PAID" | "REFERENCE_MISMATCH" | "CURRENCY_MISMATCH" | "AMOUNT_MISMATCH" | "INVALID_AMOUNT" };

/**
 * A payment may be credited only if the provider says it is paid AND it matches what OUR server expected for this reference.
 * The expected amount must come from our own database record, never from the browser or the webhook itself.
 * Amounts are integer kobo and must be exactly equal (a different amount is never "close enough").
 */
export function checkPaymentMatchesOrder(expected: ExpectedPayment, reported: ReportedPayment): PaymentCheck {
  if (!Number.isSafeInteger(expected.amountKobo) || expected.amountKobo <= 0 || !Number.isSafeInteger(reported.amountKobo) || reported.amountKobo <= 0) return { ok: false, reason: "INVALID_AMOUNT" };
  if (!reported.paid) return { ok: false, reason: "NOT_PAID" };
  if (reported.reference !== expected.reference) return { ok: false, reason: "REFERENCE_MISMATCH" };
  if (reported.currency !== expected.currency) return { ok: false, reason: "CURRENCY_MISMATCH" };
  if (reported.amountKobo !== expected.amountKobo) return { ok: false, reason: "AMOUNT_MISMATCH" };
  return { ok: true };
}

/**
 * Deterministic wallet-transaction reference for a provider event. WalletTransaction.reference is UNIQUE, so using this as the
 * reference makes a second delivery of the same event fail on the database constraint instead of crediting twice.
 */
export function depositCreditReference(provider: string, providerEventId: string): string {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
  const p = clean(provider), id = clean(providerEventId);
  if (!p || !id) throw new Error("A provider name and event id are required to build a credit reference.");
  return `DEP-${p}-${id}`;
}
