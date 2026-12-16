import { AuthTokenType, Prisma, PrismaClient } from "@prisma/client";
import { env } from "../config/env";
import { EMAIL_VERIFY_TTL_MS, PASSWORD_RESET_TTL_MS, generateToken, hashToken } from "../lib/auth-rules";
import { sendMail } from "./mailer";

type Db = PrismaClient | Prisma.TransactionClient;

/** Creates a token (invalidating older unused ones of the same type for that user) and returns the raw value to put in a link. */
export async function issueToken(db: Db, userId: string, type: AuthTokenType): Promise<string> {
  const raw = generateToken();
  await db.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } });
  await db.authToken.create({ data: { userId, type, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + (type === "EMAIL_VERIFY" ? EMAIL_VERIFY_TTL_MS : PASSWORD_RESET_TTL_MS)) } });
  return raw;
}

const link = (path: string, token: string) => `${env.FRONTEND_ORIGIN}${path}?token=${token}`;

export async function sendVerificationEmail(user: { email: string; firstName: string }, token: string) {
  await sendMail({ to: user.email, subject: "Verify your Boostora email", text: `Hi ${user.firstName}, confirm your email to activate your Boostora account. The link works for 24 hours.`, link: link("/verify-email", token), category: "SECURITY", expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
}
export async function sendPasswordResetEmail(user: { email: string; firstName: string }, token: string) {
  await sendMail({ to: user.email, subject: "Reset your Boostora password", text: `Hi ${user.firstName}, use this link to choose a new password. It works for 1 hour. If you did not ask for this, ignore this message.`, link: link("/reset-password", token), category: "SECURITY", expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
}
