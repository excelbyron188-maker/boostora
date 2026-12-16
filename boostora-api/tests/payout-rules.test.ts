import { describe, expect, it } from "vitest";
import { checkHighValuePayoutApproval, checkPayoutMatches, checkWithdrawalEligibility, payoutSubmissionOutcome, shouldDebitWithdrawal } from "../src/lib/payout-rules";

describe("Korapay payout verification rules", () => {
  const expected = { reference: "BOW_123", amountKobo: 250000, currency: "NGN" as const };
  it("accepts only an exact provider-confirmed success", () => {
    const result = checkPayoutMatches(expected, { ...expected, paid: true, failed: false });
    expect(result).toEqual({ ok: true, outcome: "PAID" });
    expect(shouldDebitWithdrawal(result)).toBe(true);
  });
  it("keeps pending and failed outcomes distinct", () => {
    expect(checkPayoutMatches(expected, { ...expected, paid: false, failed: false })).toEqual({ ok: true, outcome: "PENDING" });
    const failed = checkPayoutMatches(expected, { ...expected, paid: false, failed: true });
    expect(failed).toEqual({ ok: true, outcome: "FAILED" });
    expect(shouldDebitWithdrawal(failed)).toBe(false);
  });
  it("rejects a wrong reference, amount, currency, invalid amount or contradictory status", () => {
    expect(checkPayoutMatches(expected, { ...expected, reference: "other", paid: true, failed: false })).toMatchObject({ ok: false, reason: "REFERENCE_MISMATCH" });
    expect(checkPayoutMatches(expected, { ...expected, amountKobo: 249999, paid: true, failed: false })).toMatchObject({ ok: false, reason: "AMOUNT_MISMATCH" });
    expect(checkPayoutMatches(expected, { ...expected, currency: "USD", paid: true, failed: false })).toMatchObject({ ok: false, reason: "CURRENCY_MISMATCH" });
    expect(checkPayoutMatches(expected, { ...expected, amountKobo: 0, paid: true, failed: false })).toMatchObject({ ok: false, reason: "INVALID_AMOUNT" });
    expect(checkPayoutMatches(expected, { ...expected, paid: true, failed: true })).toMatchObject({ ok: false, reason: "CONFLICTING_STATUS" });
  });
  it("never retries an ambiguous POST result as if it failed", () => {
    expect(payoutSubmissionOutcome(422)).toBe("DEFINITIVE_FAILURE");
    for (const status of [0, 200, 408, 409, 425, 429, 500, 502, 503, 504]) expect(payoutSubmissionOutcome(status)).toBe("UNKNOWN");
  });
});


describe("withdrawal eligibility gate", () => {
  const valid = { amountKobo: 500000, minWithdrawalKobo: 500000, availableBalanceKobo: 700000, accountActive: true, accountRestricted: false, emailVerified: true, bankAccountVerified: true };
  it("allows an eligible earner or advertiser with a resolved beneficiary and sufficient wallet funds", () => {
    expect(checkWithdrawalEligibility(valid)).toEqual({ ok: true });
  });
  it("blocks inactive, restricted, unverified email and unresolved bank accounts", () => {
    expect(checkWithdrawalEligibility({ ...valid, accountActive: false })).toMatchObject({ ok: false, reason: "ACCOUNT_NOT_ACTIVE" });
    expect(checkWithdrawalEligibility({ ...valid, accountRestricted: true })).toMatchObject({ ok: false, reason: "ACCOUNT_RESTRICTED" });
    expect(checkWithdrawalEligibility({ ...valid, emailVerified: false })).toMatchObject({ ok: false, reason: "EMAIL_NOT_VERIFIED" });
    expect(checkWithdrawalEligibility({ ...valid, bankAccountVerified: false })).toMatchObject({ ok: false, reason: "BANK_NOT_VERIFIED" });
  });
  it("enforces minimum and available balance in integer kobo", () => {
    expect(checkWithdrawalEligibility({ ...valid, amountKobo: 499999 })).toMatchObject({ ok: false, reason: "BELOW_MINIMUM" });
    expect(checkWithdrawalEligibility({ ...valid, availableBalanceKobo: 499999 })).toMatchObject({ ok: false, reason: "INSUFFICIENT_BALANCE" });
    // A verified late payout can make the ledger temporarily negative after funds were released.
    // Keep the account blocked by insufficient balance rather than misclassifying its balance.
    expect(checkWithdrawalEligibility({ ...valid, availableBalanceKobo: -1 })).toMatchObject({ ok: false, reason: "INSUFFICIENT_BALANCE" });
    expect(checkWithdrawalEligibility({ ...valid, amountKobo: 1.2 })).toMatchObject({ ok: false, reason: "INVALID_AMOUNT" });
  });
});


describe("high-value payout dual approval", () => {
  const base = { amountKobo: 5_000_000, thresholdKobo: 5_000_000, actorId: "admin-b", approvedById: "admin-a" };
  it("allows a different administrator to initiate a high-value payout", () => {
    expect(checkHighValuePayoutApproval(base)).toEqual({ ok: true });
  });
  it("rejects the same administrator who approved the withdrawal", () => {
    expect(checkHighValuePayoutApproval({ ...base, actorId: "admin-a" })).toEqual({ ok: false, reason: "SAME_ADMIN_NOT_ALLOWED" });
  });
  it("fails closed when a high-value withdrawal has no recorded approver", () => {
    expect(checkHighValuePayoutApproval({ ...base, approvedById: null })).toEqual({ ok: false, reason: "APPROVAL_REQUIRED" });
  });
  it("does not require two admins below the configured threshold", () => {
    expect(checkHighValuePayoutApproval({ ...base, amountKobo: 4_999_999, actorId: "admin-a", approvedById: "admin-a" })).toEqual({ ok: true });
  });
  it("requires a third administrator to resolve a high-value stuck payout", () => {
    expect(checkHighValuePayoutApproval({ ...base, payoutInitiatedById: "admin-c", requireDifferentFromInitiator: true })).toEqual({ ok: true });
    expect(checkHighValuePayoutApproval({ ...base, actorId: "admin-c", payoutInitiatedById: "admin-c", requireDifferentFromInitiator: true })).toEqual({ ok: false, reason: "SAME_ADMIN_NOT_ALLOWED" });
    expect(checkHighValuePayoutApproval({ ...base, payoutInitiatedById: null, requireDifferentFromInitiator: true })).toEqual({ ok: false, reason: "APPROVAL_REQUIRED" });
  });
});
