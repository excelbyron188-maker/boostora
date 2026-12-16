/** Client-side checks that mirror the API rules (boostora-api/src/lib/auth-rules.ts). The API is the authority; these only give instant feedback. */

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,24}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type PasswordCheck = { id: string; label: string; ok: boolean };
export function passwordChecks(p: string): PasswordCheck[] {
  return [
    { id: "len", label: "At least 8 characters", ok: p.length >= 8 },
    { id: "letter", label: "A letter", ok: /[A-Za-z]/.test(p) },
    { id: "number", label: "A number", ok: /[0-9]/.test(p) },
    { id: "bytes", label: "Not longer than 72 bytes", ok: new TextEncoder().encode(p).length <= 72 },
  ];
}
export const validatePassword = (p: string): string | null => {
  const failed = passwordChecks(p).find(c => !c.ok);
  return failed ? ({ len: "Password must be at least 8 characters.", letter: "Password needs at least one letter.", number: "Password needs at least one number.", bytes: "Password is too long." } as Record<string, string>)[failed.id] : null;
};
export const validateUsername = (u: string) => USERNAME_PATTERN.test(u.trim()) ? null : "Use 3–24 letters, numbers or underscores.";
export const validateEmail = (e: string) => EMAIL_PATTERN.test(e.trim()) ? null : "Enter a valid email address.";
export const validateName = (n: string, label: string) => n.trim().length >= 1 && n.trim().length <= 60 ? null : `${label} is required.`;
