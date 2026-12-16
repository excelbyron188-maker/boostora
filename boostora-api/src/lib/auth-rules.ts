import { createHash, randomBytes } from "crypto";

/** Pure rules for sign-up, verification and password reset (no database), so they can be tested alone. */

export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,24}$/;

/** bcrypt only reads the first 72 bytes, so longer passwords are refused instead of silently truncated. Returns an error message or null. */
export function validatePassword(password: string): string | null {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (Buffer.byteLength(password, "utf8") > 72) return "Password is too long (72 bytes maximum).";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "Password must contain at least one letter and one number.";
  return null;
}

export const generateToken = () => randomBytes(32).toString("hex");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function tokenUsable(t: { usedAt: Date | null; expiresAt: Date }, now = new Date()) {
  return t.usedAt === null && t.expiresAt.getTime() > now.getTime();
}

/** True when a session token (iat in seconds) was issued before the password last changed. */
export function issuedBeforePasswordChange(iatSeconds: number | undefined, changedAt: Date | null): boolean {
  if (!changedAt) return false;
  if (typeof iatSeconds !== "number") return true; // a token with no issue time cannot be trusted after a password change
  return iatSeconds * 1000 < Math.floor(changedAt.getTime() / 1000) * 1000;
}
