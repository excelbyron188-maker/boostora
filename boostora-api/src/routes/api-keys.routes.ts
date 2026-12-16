import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { AccountType } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { rateLimit } from "../lib/rate-limit";
import { MAX_ACTIVE_API_KEYS, generateApiKey, SAFE_ID } from "../lib/api-keys";

/** Stage 41: advertisers manage their own API keys here (signed in with the normal session, not with a key). Mounted at /api/api-keys. */
export const apiKeysRouter = Router();
const advertiserOnly = [authenticate, requireRole(AccountType.ADVERTISER)] as const;
const createLimiter = rateLimit({ name: "api-key-create", max: 10, windowMs: 60 * 60 * 1000 });
const revokeLimiter = rateLimit({ name: "api-key-revoke", max: 20, windowMs: 60 * 60 * 1000 });
const fail = (message: string, statusCode: number, errorCode: string) => Object.assign(new Error(message), { statusCode, errorCode });
const publicShape = (k: { id: string; name: string; prefix: string; lastUsedAt: Date | null; revokedAt: Date | null; createdAt: Date }) => ({ id: k.id, name: k.name, prefix: k.prefix, lastUsedAt: k.lastUsedAt, revokedAt: k.revokedAt, createdAt: k.createdAt });

apiKeysRouter.get("/", ...advertiserOnly, async (req, res) => {
  const items = await prisma.apiKey.findMany({ where: { userId: req.authUser!.id }, orderBy: { createdAt: "desc" }, take: 50 });
  return success(res, { items: items.map(publicShape), maxActive: MAX_ACTIVE_API_KEYS });
});

// Creating a key asks for the account password again, because a key can spend the advertiser's wallet. The key is returned once and never stored.
const createSchema = z.object({ name: z.string().trim().min(2).max(40), password: z.string().min(1).max(200) });
apiKeysRouter.post("/", ...advertiserOnly, createLimiter, async (req, res) => {
  const input = createSchema.parse(req.body);
  const userId = req.authUser!.id;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) return failure(res, "Your password is not correct.", 403, "WRONG_PASSWORD");
  const generated = generateApiKey();
  const created = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`; // two simultaneous requests cannot exceed the limit
    const active = await tx.apiKey.count({ where: { userId, revokedAt: null } });
    if (active >= MAX_ACTIVE_API_KEYS) throw fail(`You can have at most ${MAX_ACTIVE_API_KEYS} active API keys. Revoke one first.`, 409, "API_KEY_LIMIT");
    return tx.apiKey.create({ data: { userId, name: input.name, prefix: generated.prefix, keyHash: generated.keyHash } });
  });
  await audit({ actorId: userId, action: "API_KEY_CREATED", entityType: "ApiKey", entityId: created.id, ipAddress: req.ip, details: { name: created.name, prefix: created.prefix } });
  return success(res, { ...publicShape(created), key: generated.key, note: "Copy this key now. It will not be shown again." }, "API key created.", 201);
});

apiKeysRouter.delete("/:id", ...advertiserOnly, revokeLimiter, async (req, res) => {
  const id = String(req.params.id);
  if (!SAFE_ID.test(id)) return failure(res, "API key not found.", 404, "API_KEY_NOT_FOUND");
  const done = await prisma.apiKey.updateMany({ where: { id, userId: req.authUser!.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (done.count !== 1) return failure(res, "API key not found or already revoked.", 404, "API_KEY_NOT_FOUND");
  await audit({ actorId: req.authUser!.id, action: "API_KEY_REVOKED", entityType: "ApiKey", entityId: id, ipAddress: req.ip });
  return success(res, { id }, "API key revoked.");
});
