/**
 * Money helpers. The backend stores every amount as integer kobo (₦1 = 100 kobo).
 * The frontend never does floating-point maths on money: it formats integer kobo for display,
 * and turns what a person types into kobo with string handling only.
 */

/** 500000 -> "₦5,000.00". Accepts integer kobo only. */
export function formatNaira(kobo: number, opts: { hideKobo?: boolean } = {}): string {
  if (!Number.isSafeInteger(kobo)) throw new Error("formatNaira expects integer kobo");
  const negative = kobo < 0;
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / 100);
  const rest = abs % 100;
  const whole = naira.toLocaleString("en-NG");
  const text = opts.hideKobo && rest === 0 ? whole : `${whole}.${String(rest).padStart(2, "0")}`;
  return `${negative ? "-" : ""}₦${text}`;
}

/** "5,000.50" or "5000" -> kobo (integer). Returns null for anything that is not a valid naira amount (max 2 decimals). */
export function parseNairaToKobo(input: string): number | null {
  const clean = input.replace(/[₦,\s]/g, "");
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!m) return null;
  const kobo = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return Number.isSafeInteger(kobo) ? kobo : null;
}
