import { randomBytes } from "crypto";

/** Commission in integer kobo. Basis points: 1000 bps = 10%. Always rounds down. */
export function calculateCommissionKobo(baseAmountKobo: number, rateBps: number): number {
  if (!Number.isSafeInteger(baseAmountKobo) || baseAmountKobo <= 0) return 0;
  if (!Number.isInteger(rateBps) || rateBps <= 0) return 0;
  return Math.floor((baseAmountKobo * rateBps) / 10000);
}

/** Social usernames are stored lowercase with no leading "@". */
export function normalizeSocialUsername(input: string): string {
  return input.trim().replace(/^@+/, "").toLowerCase();
}

/** Referral codes: up to 8 letters/digits from the username, a dash, then 6 random characters. */
export function generateReferralCode(username: string): string {
  const base = username.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase() || "BOOST";
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alike characters
  const bytes = randomBytes(6);
  let suffix = "";
  for (const b of bytes) suffix += alphabet[b % alphabet.length];
  return `${base}-${suffix}`;
}

export function normalizeReferralCode(input: string | undefined | null): string {
  return (input ?? "").trim().toUpperCase();
}

/** Money columns are 32-bit integers in PostgreSQL (about ₦21.4 million). Larger amounts must be rejected before they reach the database. */
export const MAX_DB_KOBO = 2_147_483_647;

/** Total campaign cost in integer kobo. Returns null if the numbers are not safe positive integers. */
export function calculateCampaignCostKobo(unitPriceKobo: number, quantity: number): number | null {
  if (!Number.isSafeInteger(unitPriceKobo) || !Number.isSafeInteger(quantity) || unitPriceKobo <= 0 || quantity <= 0) return null;
  const total = unitPriceKobo * quantity;
  return Number.isSafeInteger(total) && total <= MAX_DB_KOBO ? total : null;
}

export function normalizeEngagementType(input: string): string {
  return input.trim().toUpperCase().replace(/[\s-]+/g, "_");
}

const PLATFORM_HOSTS: Record<string, string[]> = {
  INSTAGRAM: ["instagram.com"],
  FACEBOOK: ["facebook.com", "fb.com", "fb.watch"],
  TIKTOK: ["tiktok.com"],
  YOUTUBE: ["youtube.com", "youtu.be"],
  X: ["x.com", "twitter.com"],
};

/** Target links must be https, and for the big platforms must belong to that platform's domain. */
export function urlMatchesPlatform(platform: string, url: string): boolean {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== "https:") return false;
  const hosts = PLATFORM_HOSTS[platform];
  if (!hosts) return true; // MUSIC / OTHER: any https link
  const host = parsed.hostname.toLowerCase();
  return hosts.some(h => host === h || host.endsWith("." + h));
}
