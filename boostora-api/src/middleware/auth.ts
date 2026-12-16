import { NextFunction, Request, Response } from "express";
import { AccountType } from "@prisma/client";
import { failure } from "../lib/http";
import { prisma } from "../lib/prisma";
import { issuedBeforePasswordChange } from "../lib/auth-rules";
import { cookieSessionToken, findSession, isAllowedCookieRequest, clearSessionCookie } from "../services/sessions";
import { env } from "../config/env";

export type AuthUser = { id: string; accountType: AccountType; status: string };
declare global { namespace Express { interface Request { authUser?: AuthUser; authSessionId?: string; /** set only by authenticateApiKey (Stage 41); lets the public API reuse the advertiser routes */ apiKeyAuthed?: boolean } } }

/**
 * Verifies the opaque cookie session, then loads the account from the database on every request, so a
 * suspension, ban or role change takes effect immediately rather than when the token expires.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  if (req.apiKeyAuthed && req.authUser) return next();
  const cookieToken = cookieSessionToken(req);
  // Cookie-authenticated state changes require the exact configured frontend Origin.
  // This blocks cross-site form/fetch CSRF while SameSite=Lax provides a second layer.
  if (cookieToken && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !isAllowedCookieRequest(req)) {
    return failure(res, "This request origin is not allowed.", 403, "CSRF_ORIGIN_REJECTED");
  }
  if (cookieToken) {
    try {
      const session = await findSession(cookieToken);
      if (!session || session.revokedAt || session.expiresAt <= new Date()) { clearSessionCookie(res); return failure(res, "Your session has ended. Please sign in again.", 401, "INVALID_TOKEN"); }
      const user = session.user;
      if (issuedBeforePasswordChange(Math.floor(session.createdAt.getTime() / 1000), user.passwordChangedAt)) { clearSessionCookie(res); return failure(res, "Your password changed. Please sign in again.", 401, "INVALID_TOKEN"); }
      if (user.status !== "ACTIVE" && user.status !== "RESTRICTED") { clearSessionCookie(res); return failure(res, "Your account is not active.", 403, "ACCOUNT_NOT_ACTIVE"); }
      req.authSessionId = session.id;
      req.authUser = { id: user.id, accountType: user.accountType, status: user.status };
      // Touch infrequently to avoid a write on every request.
      if (!session.lastSeenAt || Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
        void prisma.authSession.updateMany({ where: { id: session.id, revokedAt: null }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
      }
      return next();
    } catch (error) { return next(error); }
  }
  return failure(res, "Sign in is required.", 401, "UNAUTHENTICATED");
}

export function requireRole(...roles: AccountType[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) return failure(res, "Sign in is required.", 401, "UNAUTHENTICATED");
    if (!roles.includes(req.authUser.accountType)) return failure(res, "You do not have permission to access this resource.", 403, "FORBIDDEN");
    if (env.ADMIN_2FA_REQUIRED && req.authUser.accountType === AccountType.ADMIN) {
      try {
        const factor = await prisma.adminTwoFactor.findUnique({ where: { userId: req.authUser.id }, select: { enabledAt: true } });
        if (!factor?.enabledAt) return failure(res, "Administrator two-factor authentication must be enabled before using admin functions.", 403, "ADMIN_2FA_SETUP_REQUIRED");
      } catch (error) { return next(error); }
    }
    return next();
  };
}

/**
 * A RESTRICTED earner can still sign in and see their wallet and history, but cannot start or submit tasks,
 * upload proof, add bank accounts or request withdrawals until an admin lifts the restriction.
 */
export function requireUnrestricted(req: Request, res: Response, next: NextFunction) {
  if (req.authUser?.status === "RESTRICTED") return failure(res, "Your account is restricted while it is under review. Please contact support.", 403, "ACCOUNT_RESTRICTED");
  next();
}
