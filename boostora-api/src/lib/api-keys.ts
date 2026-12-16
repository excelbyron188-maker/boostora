import { randomBytes } from "crypto";
import { hashToken } from "./auth-rules";

/** Stage 41. Advertiser API keys. Format: bst_<43 url-safe characters> (256 bits of randomness). */
export const API_KEY_PREFIX = "bst_";
export const MAX_ACTIVE_API_KEYS = 5;
const KEY_PATTERN = /^bst_[A-Za-z0-9_-]{43}$/;

export function generateApiKey(): { key: string; prefix: string; keyHash: string } {
  const key = API_KEY_PREFIX + randomBytes(32).toString("base64url");
  return { key, prefix: key.slice(0, 10), keyHash: hashApiKey(key) };
}

export const hashApiKey = (key: string) => hashToken(key);
export const looksLikeApiKey = (value: string) => KEY_PATTERN.test(value);

/** Reads the key from "Authorization: Bearer bst_...". Returns null for anything else (including a normal sign-in token). */
export function extractApiKey(authorization: string | undefined): string | null {
  if (!authorization?.startsWith("Bearer ")) return null;
  const value = authorization.slice(7).trim();
  return looksLikeApiKey(value) ? value : null;
}

/** An id that is safe to place inside an internal URL path. */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,40}$/;
