import bcrypt from "bcryptjs";
import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { claimPersistentAttempt, clearPersistentFailures } from "../lib/login-throttle";
import { failure } from "../lib/http";

declare global { namespace Express { interface Request { adminPasswordVerified?: boolean } } }

/** Re-authenticate the administrator for a money-moving action. 5 attempts per admin per 15 minutes. */
export async function requireAdminPassword(req: Request, res: Response, next: NextFunction) {
  const adminId = req.authUser?.id;
  const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
  if (!adminId) return failure(res, "Administrator sign-in is required.", 401, "UNAUTHENTICATED");
  if (!currentPassword || currentPassword.length > 200) return failure(res, "Enter your current password to confirm this action.", 400, "CURRENT_PASSWORD_REQUIRED");
  const key = `admin-step-up:${adminId}:${req.ip || "unknown-ip"}`;
  const lock = await claimPersistentAttempt(key, 5, 15 * 60 * 1000);
  if (lock.blocked) { res.setHeader("Retry-After", String(lock.retryAfterSec)); return failure(res, "Too many password checks. Try again later.", 429, "STEP_UP_LOCKED"); }
  const user = await prisma.user.findUnique({ where: { id: adminId }, select: { passwordHash: true, accountType: true } });
  if (!user || user.accountType !== "ADMIN" || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return failure(res, "Your current password is not correct.", 403, "WRONG_PASSWORD");
  }
  await clearPersistentFailures(key);
  req.adminPasswordVerified = true;
  return next();
}
