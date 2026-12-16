import "dotenv/config";
import readline from "readline/promises";
import { PrismaClient } from "@prisma/client";

/** Owner-operated break-glass recovery. Never exposed as an HTTP endpoint. */
const prisma = new PrismaClient();
async function main() {
  if (process.env.ALLOW_ADMIN_2FA_RECOVERY !== "true") throw new Error("Set ALLOW_ADMIN_2FA_RECOVERY=true in the secured operator environment for this one-time recovery.");
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run admin:2fa-recovery -- <admin-email>");
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, accountType: true } });
  if (!user || user.accountType !== "ADMIN") throw new Error("The supplied email does not belong to an administrator.");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const reason = (await rl.question("Document the recovery reason: ")).trim();
    if (reason.length < 12) throw new Error("A recovery reason of at least 12 characters is required.");
    const confirmation = await rl.question(`Type RESET 2FA FOR ${user.email} to continue: `);
    if (confirmation !== `RESET 2FA FOR ${user.email}`) throw new Error("Confirmation did not match. No changes made.");
    await prisma.$transaction(async tx => {
      await tx.adminTwoFactor.deleteMany({ where: { userId: user.id } });
      await tx.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: {
        action: "ADMIN_2FA_EMERGENCY_RESET", entityType: "User", entityId: user.id,
        details: { email: user.email, reason, operator: "server-console" },
      } });
    });
    console.log(`Two-factor enrollment reset for ${user.email}. All sessions were revoked.`);
    console.log("Before the administrator can sign in again, temporarily set ADMIN_2FA_REQUIRED=false, redeploy, have the administrator enroll again, then restore ADMIN_2FA_REQUIRED=true.");
  } finally { rl.close(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Recovery failed."); process.exitCode = 1; }).finally(() => prisma.$disconnect());
