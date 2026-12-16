/** Stage 41. Pure helpers for admin financial reports: CSV output and date ranges. No database, no Express. */

export type Cell = string | number | boolean | Date | null | undefined;
const DAY_MS = 86_400_000;
export const MAX_REPORT_DAYS = 366;
export const MAX_REPORT_ROWS = 50_000;

/**
 * Text that starts with = + - @ tab or carriage return can be run as a formula when the file is opened in Excel or Sheets
 * ("CSV injection"). Such text is prefixed with an apostrophe. Real numbers are written as numbers and never altered.
 */
export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  let text: string;
  if (typeof value === "number") text = Number.isFinite(value) ? String(value) : "";
  else if (typeof value === "boolean") text = value ? "true" : "false";
  else if (value instanceof Date) text = Number.isNaN(value.getTime()) ? "" : value.toISOString();
  else {
    text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** RFC 4180 CSV with a header row, CRLF line endings, and a leading byte-order mark so Excel reads UTF-8 correctly. */
export function toCsv(headers: string[], rows: Cell[][]): string {
  const lines = [headers.map(csvCell).join(","), ...rows.map(r => r.map(csvCell).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** Integer kobo to a naira string with two decimals ("123456" kobo -> "1234.56"). Integer arithmetic only. */
export function koboToNaira(kobo: number): string {
  const n = Math.trunc(kobo), neg = n < 0, abs = Math.abs(n);
  return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Parses YYYY-MM-DD. Returns null for anything else, including impossible dates such as 2026-02-31. */
export function parseDay(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null;
}

/** A report period in UTC: `from` is the start of the first day, `to` is the start of the day after the last day (exclusive). */
export function reportRange(fromDay: string, toDay: string): { from: Date; to: Date; days: number } | { error: string } {
  const from = parseDay(fromDay), last = parseDay(toDay);
  if (!from || !last) return { error: "Use dates in the form YYYY-MM-DD." };
  if (last.getTime() < from.getTime()) return { error: "The end date cannot be before the start date." };
  const days = Math.round((last.getTime() - from.getTime()) / DAY_MS) + 1;
  if (days > MAX_REPORT_DAYS) return { error: `Choose a period of at most ${MAX_REPORT_DAYS} days.` };
  return { from, to: new Date(last.getTime() + DAY_MS), days };
}

export const reportFileName = (name: string, fromDay: string, toDay: string) => `boostora-${name}-${fromDay}_to_${toDay}.csv`;
