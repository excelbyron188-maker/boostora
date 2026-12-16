import { describe, expect, it } from "vitest";
import { MAX_REPORT_DAYS, csvCell, koboToNaira, parseDay, reportFileName, reportRange, toCsv } from "../src/lib/report-rules";

describe("report rules (Stage 41)", () => {
  it("quotes cells that need it", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
  it("neutralises spreadsheet formulas in text but leaves numbers alone", () => {
    for (const evil of ["=1+1", "+SUM(A1)", "-2+3", "@cmd", "\tx", "\rx"]) expect(csvCell(evil).replace(/^"/, "").startsWith("'")).toBe(true);
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(12.5)).toBe("12.5");
    expect(csvCell(Number.NaN)).toBe("");
  });
  it("writes dates in ISO form and booleans as words", () => {
    expect(csvCell(new Date("2026-12-13T10:00:00Z"))).toBe("2026-12-13T10:00:00.000Z");
    expect(csvCell(true)).toBe("true");
    expect(csvCell(new Date("nope"))).toBe("");
  });
  it("builds a CSV with BOM, header and CRLF", () => {
    const out = toCsv(["A", "B"], [["x", 1], ["y,z", 2]]);
    expect(out.startsWith("\uFEFF")).toBe(true);
    expect(out.slice(1)).toBe('A,B\r\nx,1\r\n"y,z",2\r\n');
  });
  it("converts kobo to naira with integer maths", () => {
    expect(koboToNaira(0)).toBe("0.00");
    expect(koboToNaira(5)).toBe("0.05");
    expect(koboToNaira(123456)).toBe("1234.56");
    expect(koboToNaira(-250)).toBe("-2.50");
    expect(koboToNaira(100)).toBe("1.00");
  });
  it("parses real calendar days only", () => {
    expect(parseDay("2026-12-13")?.toISOString()).toBe("2026-12-13T00:00:00.000Z");
    expect(parseDay("2026-02-31")).toBeNull();
    expect(parseDay("2026-2-3")).toBeNull();
    expect(parseDay("13/12/2026")).toBeNull();
    expect(parseDay("")).toBeNull();
  });
  it("makes an inclusive range that ends at the start of the next day", () => {
    const r = reportRange("2026-12-01", "2026-12-01");
    expect("error" in r).toBe(false);
    if (!("error" in r)) { expect(r.days).toBe(1); expect(r.to.toISOString()).toBe("2026-12-02T00:00:00.000Z"); }
    const r2 = reportRange("2026-12-30", "2027-01-02");
    if (!("error" in r2)) { expect(r2.days).toBe(4); expect(r2.to.toISOString()).toBe("2027-01-03T00:00:00.000Z"); }
  });
  it("rejects bad, reversed and over-long ranges", () => {
    expect("error" in reportRange("2026-12-05", "2026-12-01")).toBe(true);
    expect("error" in reportRange("bad", "2026-12-01")).toBe(true);
    expect("error" in reportRange("2025-01-01", "2026-12-01")).toBe(true);
    expect("error" in reportRange("2026-01-01", "2026-12-31")).toBe(false);
    expect(MAX_REPORT_DAYS).toBe(366);
  });
  it("names the file safely", () => { expect(reportFileName("deposits", "2026-12-01", "2026-12-13")).toBe("boostora-deposits-2026-12-01_to_2026-12-13.csv"); });
});
