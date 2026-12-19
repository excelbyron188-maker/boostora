/**
 * Pure helpers for the Earner screens (no React, no network), so they can be tested on their own.
 * These only give people quick feedback before they send something. The API repeats every check and is the authority.
 */
import { parseNairaToKobo } from "./money";

export type ProofType = "SCREENSHOT" | "USERNAME" | "LINK" | "ANY" | "SCREENSHOT_OR_USERNAME" | (string & {});
export type ProofFields = { screenshot: boolean; username: boolean; link: boolean; requiredHint: string };

/** Which proof inputs to show for a task, mirroring the API's task proof types. */
export function proofFieldsFor(proofType: ProofType): ProofFields {
  switch (proofType) {
    case "SCREENSHOT": return { screenshot: true, username: false, link: false, requiredHint: "A screenshot is required." };
    case "USERNAME": return { screenshot: false, username: true, link: false, requiredHint: "Your username is required." };
    case "LINK": return { screenshot: false, username: false, link: true, requiredHint: "A proof link is required." };
    case "ANY": return { screenshot: true, username: true, link: true, requiredHint: "Provide at least one: a screenshot, a username or a link." };
    default: return { screenshot: true, username: true, link: false, requiredHint: "Provide a screenshot or the username you used." };
  }
}

export const normalizeUsername = (input: string) => input.trim().replace(/^@+/, "").toLowerCase();
const USERNAME_RE = /^[a-z0-9._-]{2,40}$/;

/** Returns an error message, or null when the proof satisfies the task's proof type. */
export function checkProofInput(proofType: ProofType, p: ProofInput): string | null {
  const f = proofFieldsFor(proofType);
  const user = p.username.trim(), link = p.link.trim();
  if (user && !USERNAME_RE.test(normalizeUsername(user))) return "Enter just the username: letters, numbers, dots, dashes or underscores, no spaces.";
  if (link && !/^https:\/\/\S+$/i.test(link)) return "The proof link must start with https://";
  const has = { file: p.hasFile && f.screenshot, user: !!user && f.username, link: !!link && f.link };
  if (!has.file && !has.user && !has.link) return f.requiredHint;
  if (proofType === "SCREENSHOT" && !p.hasFile) return f.requiredHint;
  if (proofType === "USERNAME" && !user) return f.requiredHint;
  if (proofType === "LINK" && !link) return f.requiredHint;
  return null;
}

export type ProofInput = { username: string; link: string; hasFile: boolean };
/** The screenshot types the API accepts. `maxBytes` should match the API's MAX_UPLOAD_BYTES (default 2 MB). */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const DEFAULT_MAX_UPLOAD_BYTES = 2_000_000;
export function checkImageFile(file: { type: string; size: number }, maxBytes = DEFAULT_MAX_UPLOAD_BYTES): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return "Use a PNG, JPEG or WebP screenshot.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > maxBytes) return `That image is too large. The limit is ${(maxBytes / 1_000_000).toFixed(maxBytes % 1_000_000 === 0 ? 0 : 1)} MB.`;
  return null;
}

/** Whole seconds from `now` until `iso` (never negative). */
export function secondsUntil(iso: string | null | undefined, now: number = Date.now()): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : Math.max(0, Math.ceil((t - now) / 1000));
}
/** 125 -> "2:05"; 3725 -> "1:02:05" */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

export type WithdrawalCheck = { ok: true; amountKobo: number } | { ok: false; error: string };
export function checkWithdrawal(input: { amount: string; availableKobo: number; minKobo: number; bankAccountId: string }): WithdrawalCheck {
  if (!input.bankAccountId) return { ok: false, error: "Choose a bank account." };
  const kobo = parseNairaToKobo(input.amount);
  if (kobo === null || kobo <= 0) return { ok: false, error: "Enter a valid amount in naira." };
  if (kobo < input.minKobo) return { ok: false, error: `The minimum withdrawal is ₦${(input.minKobo / 100).toLocaleString("en-NG")}.` };
  if (kobo > input.availableKobo) return { ok: false, error: "That is more than your available balance." };
  return { ok: true, amountKobo: kobo };
}

export type BankFormErrors = Partial<Record<"bank" | "accountNumber" | "accountName", string>>;
export function checkBankForm(f: { bankCode: string; accountNumber: string; accountName?: string }): BankFormErrors {
  const e: BankFormErrors = {};
  if (!f.bankCode) e.bank = "Choose your bank.";
  if (!/^\d{10}$/.test(f.accountNumber.trim())) e.accountNumber = "Enter the 10-digit account number.";
  // During account resolution the name is not known yet, so omission is valid.
  // When supplied (for example after resolution), reject incomplete names.
  if (f.accountName !== undefined && f.accountName.trim().length < 2) e.accountName = "Enter the verified account name.";
  return e;
}

export type SocialFormErrors = Partial<Record<"username" | "profileUrl", string>>;
export function checkSocialForm(f: { username: string; profileUrl: string }): SocialFormErrors {
  const e: SocialFormErrors = {};
  const u = normalizeUsername(f.username);
  if (u.length < 2) e.username = "Enter your username.";
  else if (!/^[a-z0-9._-]+$/.test(u)) e.username = "Use letters, numbers, dots, underscores or hyphens only.";
  else if (u.length > 60) e.username = "That username is too long.";
  if (f.profileUrl.trim() && !/^https:\/\/\S+$/i.test(f.profileUrl.trim())) e.profileUrl = "The profile link must start with https://";
  return e;
}

/** A fresh key for one withdrawal attempt. Reused if the person retries the same request, so a double tap cannot create two. */
export function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.padEnd(8, "0");
}

export const mask = (last4: string) => `•••• ${last4}`;

export function shareText(code: string, link: string) {
  return `Join me on Boostora and earn from simple social tasks. Use my code ${code} or sign up here: ${link}`;
}

/** A link for a support contact entry, or null when the value is not something we can safely turn into one. */
export function contactHref(kind: "email" | "whatsapp" | "telegram", value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^https:\/\//i.test(v)) return v;
  if (kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : null;
  if (kind === "whatsapp") { const digits = v.replace(/[^\d]/g, ""); return digits.length >= 8 ? `https://wa.me/${digits}` : null; }
  const handle = v.replace(/^@/, "");
  return /^[A-Za-z0-9_]{4,32}$/.test(handle) ? `https://t.me/${handle}` : null;
}
