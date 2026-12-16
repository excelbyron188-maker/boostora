import { describe, expect, it } from "vitest";
import { formatNaira, parseNairaToKobo } from "../src/lib/money";

describe("formatNaira", () => {
  it("formats integer kobo", () => {
    expect(formatNaira(0)).toBe("₦0.00");
    expect(formatNaira(50_000)).toBe("₦500.00");
    expect(formatNaira(500_000)).toBe("₦5,000.00");
    expect(formatNaira(1_234_567)).toBe("₦12,345.67");
    expect(formatNaira(5)).toBe("₦0.05");
  });
  it("handles negatives and hideKobo", () => {
    expect(formatNaira(-250)).toBe("-₦2.50");
    expect(formatNaira(500_000, { hideKobo: true })).toBe("₦5,000");
    expect(formatNaira(500_050, { hideKobo: true })).toBe("₦5,000.50");
  });
  it("refuses non-integers", () => {
    expect(() => formatNaira(10.5)).toThrow();
    expect(() => formatNaira(NaN)).toThrow();
  });
});

describe("parseNairaToKobo", () => {
  it("parses valid amounts without floating point", () => {
    expect(parseNairaToKobo("5000")).toBe(500_000);
    expect(parseNairaToKobo("5,000.5")).toBe(500_050);
    expect(parseNairaToKobo("₦0.07")).toBe(7);
    expect(parseNairaToKobo("19.99")).toBe(1_999);
    expect(parseNairaToKobo("0.29")).toBe(29);
  });
  it("rejects invalid input", () => {
    for (const bad of ["", "abc", "1.234", "-5", "1e3", "1.", ".5", "5 000 0000000000000"]) expect(parseNairaToKobo(bad)).toBeNull();
  });
});
