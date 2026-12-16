import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { claimPersistentAttempt, clearPersistentFailures } from "../lib/login-throttle";

/** Verifies a user's current password, with a per-user persistent attempt limit. */
export async function verifyUserCurrentPassword(userId: string, currentPassword: string): Promise<boolean> {
  if (!currentPassword || currentPassword.length > 200) return false;
  const key = `user-step-up:${userId}`;
  const lock = await claimPersistentAttempt(key, 5, 15 * 60 * 1000);
  if (lock.blocked) return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  const valid = !!user && await bcrypt.compare(currentPassword, user.passwordHash);
  if (valid) await clearPersistentFailures(key);
  return valid;
}
