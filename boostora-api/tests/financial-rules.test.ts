import { describe, expect, it } from "vitest";
import { calculateFinancialPosition, isValidKoboAmount, MAX_KOBO_AMOUNT } from "../src/lib/financial-rules";

describe("wallet ledger arithmetic", () => {
  it("counts only the supplied completed credits and debits in integer kobo", () => {
    const result = calculateFinancialPosition([
      { type: "DEPOSIT", amountKobo: 100_000 },
      { type: "TASK_REWARD", amountKobo: 25_000 },
      { type: "CAMPAIGN_DEBIT", amountKobo: 40_000 },
      { type: "WITHDRAWAL", amountKobo: 10_000 },
    ], 20_000, 500);
    expect(result).toEqual({ ledgerBalanceKobo: 75_000, reservedKobo: 20_500, availableBalanceKobo: 54_500 });
  });

  it("treats refund and adjustment entries as credits and never rounds fractional kobo", () => {
    expect(calculateFinancialPosition([
      { type: "REFUND", amountKobo: 500 },
      { type: "ADJUSTMENT", amountKobo: 100 },
    ], 0, 0).availableBalanceKobo).toBe(600);
    expect(() => calculateFinancialPosition([{ type: "DEPOSIT", amountKobo: 1.5 }], 0, 0)).toThrow("Invalid ledger amount.");
  });

  it("fails closed when reservations or balances are invalid or exceed safe precision", () => {
    expect(() => calculateFinancialPosition([], -1, 0)).toThrow("Invalid withdrawal reservation amount.");
    expect(() => calculateFinancialPosition([{ type: "DEPOSIT", amountKobo: Number.MAX_SAFE_INTEGER }], 0, 0)).not.toThrow();
    expect(() => calculateFinancialPosition([
      { type: "DEPOSIT", amountKobo: Number.MAX_SAFE_INTEGER },
      { type: "DEPOSIT", amountKobo: 1 },
    ], 0, 0)).toThrow("Wallet balance exceeds safe integer precision.");
  });

  it("caps request amounts below the Prisma Int limit and accepts only positive integer kobo", () => {
    expect(isValidKoboAmount(1)).toBe(true);
    expect(isValidKoboAmount(MAX_KOBO_AMOUNT)).toBe(true);
    for (const amount of [0, -1, 1.1, NaN, Infinity, MAX_KOBO_AMOUNT + 1, 2 ** 53]) expect(isValidKoboAmount(amount)).toBe(false);
  });
});
