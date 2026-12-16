import { NextFunction, Request, Response } from "express";
import { failure } from "../lib/http";
import { prisma } from "../lib/prisma";
import { sharedRateLimitHit } from "../lib/rate-limit";
import { extractApiKey, hashApiKey } from "../lib/api-keys";

const TOUCH_EVERY_MS = 5 * 60_000;

/**
 * Authenticates a request with an advertiser API key (Stage 41). Only ACTIVE advertiser accounts can use a key, and the
 * account is loaded from the database on every call, so suspending an account or revoking a key takes effect at once.
 */
export async function authenticateApiKey(req: Request, res: Response, next: NextFunction) {
  const key = extractApiKey(req.headers.authorization);
  if (!key) return failure(res, "Send your API key as: Authorization: Bearer bst_...", 401, "API_KEY_REQUIRED");
  try {
    const row = await prisma.apiKey.findUnique({ where: { keyHash: hashApiKey(key) }, include: { user: { select: { id: true, accountType: true, status: true } } } });
    if (!row || row.revokedAt) return failure(res, "That API key is not valid.", 401, "INVALID_API_KEY");
    if (row.user.accountType !== "ADVERTISER" || row.user.status !== "ACTIVE") return failure(res, "This account cannot use the API right now.", 403, "ACCOUNT_NOT_ACTIVE");
    const limit = await sharedRateLimitHit(`public-api-key:${row.id}`, 120, 60_000);
    if (!limit.allowed) { res.setHeader("Retry-After", String(limit.retryAfterSec)); return failure(res, "Too many requests. Please slow down.", 429, "RATE_LIMITED"); }
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) prisma.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    req.authUser = { id: row.user.id, accountType: row.user.accountType, status: row.user.status };
    req.apiKeyAuthed = true;
    return next();
  } catch (error) {
    return next(error);
  }
}
