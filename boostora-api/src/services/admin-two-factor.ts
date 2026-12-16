import { createHash, randomBytes } from "crypto";
import { encryptWithKey, decryptWithKey } from "../lib/crypto";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";

import { generateTotpEnrollment, verifyTotp } from "../lib/totp";
const codeHash = (code: string) => createHash("sha256").update(code).digest("hex");
export async function beginAdminTwoFactor(userId: string, email: string) {
  const current = await prisma.adminTwoFactor.findUnique({ where: { userId }, select: { enabledAt: true } });
  if (current?.enabledAt) throw new Error("Administrator two-factor authentication is already enabled.");
  const enrollment = generateTotpEnrollment(email);
  await prisma.adminTwoFactor.upsert({
    where: { userId },
    create: { userId, secretEncrypted: encryptWithKey(enrollment.secret, env.BANK_ENCRYPTION_KEY), enabledAt: null, backupCodeHashes: [] },
    update: { secretEncrypted: encryptWithKey(enrollment.secret, env.BANK_ENCRYPTION_KEY), enabledAt: null, backupCodeHashes: [], lastUsedStep: null },
  });
  return enrollment;
}
export async function confirmAdminTwoFactor(userId: string, code: string) {
  const row = await prisma.adminTwoFactor.findUnique({ where: { userId } });
  if (!row || row.enabledAt) return null;
  const secret = decryptWithKey(row.secretEncrypted, env.BANK_ENCRYPTION_KEY);
  const step = verifyTotp(secret, code);
  if (step === null) return null;
  const backupCodes = Array.from({ length: 10 }, () => randomBytes(10).toString("hex").toUpperCase());
  const claimed = await prisma.adminTwoFactor.updateMany({ where: { id: row.id, enabledAt: null }, data: { enabledAt: new Date(), lastUsedStep: BigInt(step), backupCodeHashes: backupCodes.map(codeHash) } });
  if (claimed.count !== 1) return null; // only one concurrent confirmation can win and receive the valid codes
  return backupCodes;
}
export async function verifyAdminSecondFactor(userId: string, code: string) {
  const row = await prisma.adminTwoFactor.findUnique({ where: { userId } });
  if (!row?.enabledAt) return false;
  const backupHash = codeHash(code.trim().toUpperCase());
  if (row.backupCodeHashes.includes(backupHash)) {
    // Atomic array_remove prevents two concurrent logins from redeeming the same backup code
    // or restoring a different code consumed by another request.
    const consumed = await prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE "AdminTwoFactor" SET "backupCodeHashes" = array_remove("backupCodeHashes", ${backupHash}), "updatedAt" = NOW()
      WHERE "id" = ${row.id} AND ${backupHash} = ANY("backupCodeHashes") RETURNING "id"
    `;
    return consumed.length === 1;
  }
  const secret = decryptWithKey(row.secretEncrypted, env.BANK_ENCRYPTION_KEY);
  const step = verifyTotp(secret, code);
  if (step === null || (row.lastUsedStep !== null && BigInt(step) <= row.lastUsedStep)) return false;
  const result = await prisma.adminTwoFactor.updateMany({ where: { id: row.id, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: BigInt(step) } }] }, data: { lastUsedStep: BigInt(step) } });
  return result.count === 1;
}
export async function adminTwoFactorStatus(userId: string) {
  const row = await prisma.adminTwoFactor.findUnique({ where: { userId }, select: { enabledAt: true, backupCodeHashes: true } });
  return { enabled: !!row?.enabledAt, remainingBackupCodes: row?.backupCodeHashes.length ?? 0 };
}

export async function rotateAdminBackupCodes(userId: string) {
  const backupCodes = Array.from({ length: 10 }, () => randomBytes(10).toString("hex").toUpperCase());
  const result = await prisma.adminTwoFactor.updateMany({ where: { userId, enabledAt: { not: null } }, data: { backupCodeHashes: backupCodes.map(codeHash) } });
  return result.count === 1 ? backupCodes : null;
}
