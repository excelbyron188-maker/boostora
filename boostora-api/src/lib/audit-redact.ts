/**
 * Audit details must never contain secrets. Any key whose name suggests a password, token, secret, authorisation header,
 * card/PIN/OTP value or a full bank account number is replaced with "[redacted]" (at any depth) before the row is written.
 * Last-4 fields such as `accountNumberLast4` are deliberately kept. Pure function, no database.
 */
// Compared against the key with punctuation removed and lower-cased (so "access_token" and "accessToken" both match).
const CONTAINS = ["password", "passwd", "passphrase", "token", "secret", "authorization", "cookie", "apikey", "privatekey", "cardnumber", "accountnumber"];
const EXACT = new Set(["otp", "pin", "cvv", "cvc", "code2fa"]);
const isSensitive = (key: string) => {
  const k = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (k.endsWith("last4")) return false; // e.g. accountNumberLast4 is safe to keep
  return EXACT.has(k) || CONTAINS.some(w => k.includes(w));
};
const MAX_DEPTH = 6;

export function redactDetails(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) return value.map(v => redactDetails(v, depth + 1));
  if (value instanceof Date) return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = isSensitive(k) ? "[redacted]" : redactDetails(v, depth + 1);
  }
  return out;
}
