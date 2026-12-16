import { createHash } from "crypto";
import { prisma } from "./prisma";
/** Account-key helpers shared by email and username sign-ins. */
export const loginKey = (identifier: string) => identifier.trim().toLowerCase().slice(0, 160);
export const accountLoginKey = (userId: string) => `user:${userId}`;
export const loginKeyFor = (user: { id: string } | null, identifier: string) => user ? accountLoginKey(user.id) : `name:${loginKey(identifier)}`;
export const loginIpKeyFor = (user: { id: string } | null, identifier: string, ip: string) => `login-ip:${user?.id ?? createHash("sha256").update(loginKey(identifier)).digest("hex")}:${ip}`.slice(0, 240);
export const accountCeilingKey = (userId: string) => `login-account:${userId}`;
export const adminTwoFactorKey = (userId: string, ip: string) => `admin-2fa:${userId}:${ip}`.slice(0, 240);

export async function persistentFailureCount(key: string): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ count: number }>>`SELECT "count" FROM "LoginFailureBucket" WHERE "key" = ${key} AND "expiresAt" > NOW()`;
  return rows[0]?.count ?? 0;
}


/** Persistent cross-instance lockout. A single atomic PostgreSQL statement counts concurrent failures. */
export async function claimPersistentAttempt(key: string, max = 10, windowMs = 15 * 60 * 1000) {
  const rows = await prisma.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
    INSERT INTO "LoginFailureBucket" ("key", "count", "expiresAt", "updatedAt")
    VALUES (${key}, 1, NOW() + (${windowMs} * INTERVAL '1 millisecond'), NOW())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "LoginFailureBucket"."expiresAt" <= NOW() THEN 1 ELSE "LoginFailureBucket"."count" + 1 END,
      "expiresAt" = CASE WHEN "LoginFailureBucket"."expiresAt" <= NOW() THEN NOW() + (${windowMs} * INTERVAL '1 millisecond') ELSE "LoginFailureBucket"."expiresAt" END,
      "updatedAt" = NOW()
    RETURNING "count", "expiresAt"
  `;
  const row = rows[0];
  return row.count > max ? { blocked: true, retryAfterSec: Math.max(1, Math.ceil((row.expiresAt.getTime() - Date.now()) / 1000)) } : { blocked: false, retryAfterSec: 0 };
}
export async function clearPersistentFailures(key: string) { await prisma.loginFailureBucket.deleteMany({ where: { key } }); }

/** Deterministic in-memory tracker retained only for unit tests and compatibility; routes use PostgreSQL above. */
export function createFailureTracker(max: number, windowMs: number, now: () => number = Date.now, maxKeys = 50_000) {
  const map = new Map<string, { count: number; resetAt: number }>();
  const live = (key: string) => { const e = map.get(key); if (e && e.resetAt <= now()) { map.delete(key); return undefined; } return e; };
  return {
    isBlocked(key: string) { const e = live(key); return e && e.count >= max ? { blocked: true, retryAfterSec: Math.max(1, Math.ceil((e.resetAt - now()) / 1000)) } : { blocked: false, retryAfterSec: 0 }; },
    recordFailure(key: string) { const e = live(key); if (e) { e.count += 1; return; } if (map.size >= maxKeys) { for (const [k, v] of map) if (v.resetAt <= now()) map.delete(k); if (map.size >= maxKeys) return; } map.set(key, { count: 1, resetAt: now() + windowMs }); },
    clear(key: string) { map.delete(key); },
    sweep() { const t = now(); for (const [k, v] of map) if (v.resetAt <= t) map.delete(k); },
  };
}
export function claimAttempt(tracker: ReturnType<typeof createFailureTracker>, key: string) {
  const lock = tracker.isBlocked(key); if (!lock.blocked) tracker.recordFailure(key); return lock;
}
