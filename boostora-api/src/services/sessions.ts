import { createHash, randomBytes } from "crypto";
import type { Request, Response } from "express";
import { env } from "../config/env";
import { isAllowedFrontendOrigin, sessionCookieName, sessionCookieOptions } from "../lib/cookie-rules";
import { prisma } from "../lib/prisma";

export const SESSION_COOKIE = sessionCookieName(env.NODE_ENV === "production");
const hash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const parseCookies = (header: string | undefined): Record<string, string> => Object.fromEntries((header ?? "").split(";").map(part => {
  const i = part.indexOf("="); if (i < 0) return ["", ""];
  const key = part.slice(0, i).trim();
  try { return [key, decodeURIComponent(part.slice(i + 1).trim())]; } catch { return [key, ""]; }
}).filter(([key]) => key));
export const readSessionCookie = (req: Request) => parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;

export async function createSession(input: { userId: string; remember: boolean; ip?: string; userAgent?: string }) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (input.remember ? 30 : 7) * 24 * 60 * 60 * 1000);
  const session = await prisma.authSession.create({ data: {
    userId: input.userId, tokenHash: hash(token), expiresAt,
    ipAddress: input.ip?.slice(0, 64), userAgent: input.userAgent?.slice(0, 500),
  }, select: { id: true, expiresAt: true } });
  return { token, session };
}

export async function findSession(token: string) {
  if (token.length < 40 || token.length > 100) return null;
  return prisma.authSession.findUnique({ where: { tokenHash: hash(token) }, include: { user: { select: { id: true, accountType: true, status: true, passwordChangedAt: true } } } });
}

export async function revokeSession(token: string) {
  if (token.length < 40 || token.length > 100) return;
  await prisma.authSession.updateMany({ where: { tokenHash: hash(token), revokedAt: null }, data: { revokedAt: new Date() } });
}
export async function revokeAllSessions(userId: string, exceptTokenHash?: string) {
  await prisma.authSession.updateMany({ where: { userId, revokedAt: null, ...(exceptTokenHash ? { tokenHash: { not: exceptTokenHash } } : {}) }, data: { revokedAt: new Date() } });
}

export function setSessionCookie(res: Response, token: string, remember: boolean) {
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(env.NODE_ENV === "production", remember));
}
export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions(env.NODE_ENV === "production", false));
}
export function cookieSessionToken(req: Request) { return readSessionCookie(req); }
export function isAllowedCookieRequest(req: Request) {
  const origin = req.get("origin");
  return isAllowedFrontendOrigin(origin, env.FRONTEND_ORIGIN);
}
export const sessionTokenHash = hash;
