import { NextFunction, Request, Response } from "express";
import { prisma } from "./prisma";
import { failure } from "./http";

/** Bounded per-process limiter for the high-volume global safety net. Sensitive routes use the shared PostgreSQL limiter below. */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now, maxKeys = 50_000) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return {
    hit(key: string): { allowed: boolean; retryAfterSec: number } {
      const t = now(); const entry = hits.get(key);
      if (!entry || entry.resetAt <= t) {
        if (entry) hits.delete(key);
        if (hits.size >= maxKeys) {
          for (const [existingKey, value] of hits) if (value.resetAt <= t) hits.delete(existingKey);
          // A full map must not turn a burst of distinct source IPs into a platform-wide
          // outage. Evict the oldest bucket; sensitive routes still have shared DB limits.
          if (hits.size >= maxKeys) {
            const oldestKey = hits.keys().next().value as string | undefined;
            if (oldestKey !== undefined) hits.delete(oldestKey);
          }
        }
        hits.set(key, { count: 1, resetAt: t + windowMs }); return { allowed: true, retryAfterSec: 0 };
      }
      entry.count += 1;
      if (entry.count > max) return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - t) / 1000)) };
      // Refresh insertion order only for allowed traffic so blocked keys do not pin
      // themselves in the bounded map and evict active clients.
      hits.delete(key);
      hits.set(key, entry);
      return { allowed: true, retryAfterSec: 0 };
    },
    sweep() { const t = now(); for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k); },
    size() { return hits.size; },
  };
}

const globalLimiter = createLimiter(1_200, 60_000, Date.now, 50_000);
export function inMemoryGlobalRateLimit() {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = globalLimiter.hit(req.ip ?? "unknown");
    if (result.allowed) return next();
    res.setHeader("Retry-After", String(result.retryAfterSec));
    return failure(res, "Too many requests. Please wait and try again.", 429, "RATE_LIMITED");
  };
}
export function sweepGlobalRateLimit() { globalLimiter.sweep(); }
export function globalRateLimitSize() { return globalLimiter.size(); }

export async function sharedRateLimitHit(key: string, max: number, windowMs: number) {
  const rows = await prisma.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
    INSERT INTO "RateLimitBucket" ("key", "count", "expiresAt", "updatedAt")
    VALUES (${key}, 1, NOW() + (${windowMs} * INTERVAL '1 millisecond'), NOW())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."expiresAt" <= NOW() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= NOW() THEN NOW() + (${windowMs} * INTERVAL '1 millisecond') ELSE "RateLimitBucket"."expiresAt" END,
      "updatedAt" = NOW()
    RETURNING "count", "expiresAt"
  `;
  const row = rows[0];
  return { allowed: row.count <= max, retryAfterSec: row.count <= max ? 0 : Math.max(1, Math.ceil((row.expiresAt.getTime() - Date.now()) / 1000)) };
}

export function rateLimit(opts: { name: string; max: number; windowMs: number }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${opts.name}:${req.ip ?? "unknown"}`.slice(0, 240);
    sharedRateLimitHit(key, opts.max, opts.windowMs).then(result => {
      if (result.allowed) return next();
      res.setHeader("Retry-After", String(result.retryAfterSec));
      return failure(res, "Too many requests. Please wait and try again.", 429, "RATE_LIMITED");
    }).catch(error => next(error));
  };
}
