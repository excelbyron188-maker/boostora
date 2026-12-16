export type PayoutVerification = { reference: string; amountKobo: number; currency: string; paid: boolean; failed: boolean };
export type PayoutMatch = { ok: true; outcome: "PAID" | "FAILED" | "PENDING" } | { ok: false; reason: "REFERENCE_MISMATCH" | "AMOUNT_MISMATCH" | "CURRENCY_MISMATCH" | "INVALID_AMOUNT" | "CONFLICTING_STATUS" };

/** Provider truth must match our immutable withdrawal order before any ledger debit or reservation release. */
export function checkPayoutMatches(expected: { reference: string; amountKobo: number; currency: "NGN" }, actual: PayoutVerification): PayoutMatch {
  if (!Number.isSafeInteger(expected.amountKobo) || expected.amountKobo <= 0 || !Number.isSafeInteger(actual.amountKobo) || actual.amountKobo <= 0) return { ok: false, reason: "INVALID_AMOUNT" };
  if (actual.reference !== expected.reference) return { ok: false, reason: "REFERENCE_MISMATCH" };
  if (actual.currency !== expected.currency) return { ok: false, reason: "CURRENCY_MISMATCH" };
  if (actual.amountKobo !== expected.amountKobo) return { ok: false, reason: "AMOUNT_MISMATCH" };
  if (actual.paid && actual.failed) return { ok: false, reason: "CONFLICTING_STATUS" };
  return { ok: true, outcome: actual.paid ? "PAID" : actual.failed ? "FAILED" : "PENDING" };
}

/** 4xx responses are provider rejections; network errors, timeouts and 5xx responses are ambiguous. */
export function payoutSubmissionOutcome(statusCode: number): "DEFINITIVE_FAILURE" | "UNKNOWN" {
  return Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 500 && ![408, 409, 425, 429].includes(statusCode) ? "DEFINITIVE_FAILURE" : "UNKNOWN";
}


export type HighValuePayoutApprovalInput = {
  amountKobo: number;
  thresholdKobo: number;
  actorId: string;
  approvedById: string | null;
  payoutInitiatedById?: string | null;
  /** When resolving a stuck payout, the resolver must also differ from the payout initiator. */
  requireDifferentFromInitiator?: boolean;
};
export type HighValuePayoutApproval = { ok: true } | { ok: false; reason: "APPROVAL_REQUIRED" | "SAME_ADMIN_NOT_ALLOWED" };

/** Enforce independent admin control for high-value payout actions. Fail closed if historical rows lack approver attribution. */
export function checkHighValuePayoutApproval(input: HighValuePayoutApprovalInput): HighValuePayoutApproval {
  if (!Number.isSafeInteger(input.amountKobo) || !Number.isSafeInteger(input.thresholdKobo) || input.amountKobo < 0 || input.thresholdKobo < 0) return { ok: false, reason: "APPROVAL_REQUIRED" };
  if (input.amountKobo < input.thresholdKobo) return { ok: true };
  if (!input.approvedById) return { ok: false, reason: "APPROVAL_REQUIRED" };
  if (input.actorId === input.approvedById) return { ok: false, reason: "SAME_ADMIN_NOT_ALLOWED" };
  if (input.requireDifferentFromInitiator && (!input.payoutInitiatedById || input.actorId === input.payoutInitiatedById)) return { ok: false, reason: input.payoutInitiatedById ? "SAME_ADMIN_NOT_ALLOWED" : "APPROVAL_REQUIRED" };
  return { ok: true };
}

/** The only safe debit is after a verified successful provider state. */
export function shouldDebitWithdrawal(match: PayoutMatch): boolean {
  return match.ok && match.outcome === "PAID";
}

export type WithdrawalEligibilityInput = {
  amountKobo: number;
  minWithdrawalKobo: number;
  availableBalanceKobo: number;
  accountActive: boolean;
  accountRestricted: boolean;
  emailVerified: boolean;
  bankAccountVerified: boolean;
};
export type WithdrawalEligibility = { ok: true } | { ok: false; reason: "ACCOUNT_NOT_ACTIVE" | "ACCOUNT_RESTRICTED" | "EMAIL_NOT_VERIFIED" | "BANK_NOT_VERIFIED" | "BELOW_MINIMUM" | "INSUFFICIENT_BALANCE" | "INVALID_AMOUNT" };

/** Current product KYC/eligibility gate: active + unrestricted + verified email + provider-resolved beneficiary bank account. */
export function checkWithdrawalEligibility(input: WithdrawalEligibilityInput): WithdrawalEligibility {
  if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0 || !Number.isSafeInteger(input.availableBalanceKobo)) return { ok: false, reason: "INVALID_AMOUNT" };
  if (!input.accountActive) return { ok: false, reason: "ACCOUNT_NOT_ACTIVE" };
  if (input.accountRestricted) return { ok: false, reason: "ACCOUNT_RESTRICTED" };
  if (!input.emailVerified) return { ok: false, reason: "EMAIL_NOT_VERIFIED" };
  if (!input.bankAccountVerified) return { ok: false, reason: "BANK_NOT_VERIFIED" };
  if (input.amountKobo < input.minWithdrawalKobo) return { ok: false, reason: "BELOW_MINIMUM" };
  if (input.amountKobo > input.availableBalanceKobo) return { ok: false, reason: "INSUFFICIENT_BALANCE" };
  return { ok: true };
}
