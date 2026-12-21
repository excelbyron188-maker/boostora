import { Router } from "express";
import bcrypt from "bcryptjs";
import { createSession, setSessionCookie, clearSessionCookie, cookieSessionToken, revokeAllSessions, revokeSession } from "../services/sessions";
import { accountLoginKey, claimPersistentAttempt, clearPersistentFailures, loginIpKeyFor, accountCeilingKey, adminTwoFactorKey, persistentFailureCount } from "../lib/login-throttle";
import { AccountType, AccountStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { success, failure } from "../lib/http";
import { authenticate } from "../middleware/auth";
import { audit } from "../services/audit";
import { notify, notifyActiveAdmins } from "../services/notifications";
import { rateLimit, sharedRateLimitHit } from "../lib/rate-limit";
import { verifyCaptcha } from "../lib/captcha";
import { loginRequiresCaptcha, emailLimitKey } from "../lib/abuse-rules";
import { enqueueEmail } from "../services/email-outbox";
import { TERMS_VERSION } from "../lib/terms";
import { beginAdminTwoFactor, confirmAdminTwoFactor, verifyAdminSecondFactor, adminTwoFactorStatus, rotateAdminBackupCodes } from "../services/admin-two-factor";

// A real bcrypt hash of a random string: compared when the account does not exist, so "no such user" takes as long as "wrong password".
const DUMMY_HASH = bcrypt.hashSync("boostora-dummy-" + Math.random(), 12);
const loginLimiter = rateLimit({ name: "login", max: 60, windowMs: 15 * 60 * 1000 });
const registerLimiter = rateLimit({ name: "register", max: 10, windowMs: 60 * 60 * 1000 });
const lookupLimiter = rateLimit({ name: "username-check", max: 20, windowMs: 10 * 60 * 1000 });
const emailLimiter = rateLimit({ name: "auth-email", max: 5, windowMs: 60 * 60 * 1000 });
const passwordChangeLimiter = rateLimit({ name: "password-change", max: 5, windowMs: 15 * 60 * 1000 });
const tokenLimiter = rateLimit({ name: "auth-token", max: 20, windowMs: 60 * 60 * 1000 });
const twoFactorEnrollLimiter = rateLimit({ name: "admin-2fa-enroll", max: 5, windowMs: 60 * 60 * 1000 });
const twoFactorConfirmLimiter = rateLimit({ name: "admin-2fa-confirm", max: 10, windowMs: 15 * 60 * 1000 });
const failToken = (message: string, code: string) => Object.assign(new Error(message), { statusCode: 400, errorCode: code });
const passwordField = z.string().max(200).superRefine((v, ctx) => { const e = validatePassword(v); if (e) ctx.addIssue({ code: "custom", message: e }); });
import { generateReferralCode, normalizeReferralCode } from "../lib/pure";
import { USERNAME_PATTERN, hashToken, tokenUsable, validatePassword } from "../lib/auth-rules";
import { issueToken, sendPasswordResetEmail, sendVerificationEmail } from "../services/auth-tokens";

export const authRouter = Router();

const registerSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  username: z.string().trim().regex(USERNAME_PATTERN, "Use 3-24 letters, numbers or underscores."),
  email: z.string().trim().email().max(160).transform(v => v.toLowerCase()),
  password: passwordField,
  accountType: z.enum(["EARNER", "ADVERTISER"]),
  referralCode: z.string().trim().max(24).optional().or(z.literal("")),
  acceptedTerms: z.literal(true),
  captchaToken: z.string().optional(),
});

authRouter.post("/register", registerLimiter, async (req, res) => {
  const input = registerSchema.parse(req.body);
  if (!(await verifyCaptcha(input.captchaToken, req.ip))) return failure(res, "Please complete the security check and try again.", 400, "CAPTCHA_FAILED");
  const existingEmail = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true, email: true } });
  if (existingEmail) {
    const noticeHourly = await sharedRateLimitHit(emailLimitKey("register-notice", existingEmail.email), 3, 60 * 60 * 1000);
    const noticeDaily = await sharedRateLimitHit(`${emailLimitKey("register-notice", existingEmail.email)}:daily`, 10, 24 * 60 * 60 * 1000);
    if (noticeHourly.allowed && noticeDaily.allowed) await enqueueEmail({ to: existingEmail.email, subject: "A Boostora account sign-up was attempted", text: "Someone tried to create a Boostora account using this email address. If this was you, sign in or reset your password. If not, you can ignore this message.", category: "SECURITY" }).catch(() => undefined);
    return failure(res, "Could not create the account. If you already have an account, try signing in or resetting your password.", 409, "ACCOUNT_CREATE_FAILED");
  }
  const existingUsername = await prisma.user.findFirst({ where: { username: { equals: input.username, mode: "insensitive" } }, select: { id: true } });
  if (existingUsername) return failure(res, "That username is already in use.", 409, "USERNAME_TAKEN");

  const code = normalizeReferralCode(input.referralCode);
  const referrer = code ? await prisma.user.findUnique({ where: { referralCode: code } }) : null;
  if (code && (!referrer || referrer.status !== AccountStatus.ACTIVE || referrer.accountType === AccountType.ADMIN)) return failure(res, "That referral code is not valid.", 422, "INVALID_REFERRAL_CODE");
  const passwordHash = await bcrypt.hash(input.password, 12);

  // User and referral relationship are created together or not at all. referredUserId is unique,
  // so a user can only ever be attributed to one referrer; a brand-new account cannot refer itself.
  const user = await prisma.$transaction(async tx => {
    if (referrer) {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${referrer.id} FOR UPDATE`;
      const currentReferrer = await tx.user.findUnique({ where: { id: referrer.id }, select: { status: true, accountType: true, signupIp: true } });
      if (!currentReferrer || currentReferrer.status !== AccountStatus.ACTIVE || currentReferrer.accountType === AccountType.ADMIN) {
        throw Object.assign(new Error("That referral code is no longer valid."), { statusCode: 422, errorCode: "INVALID_REFERRAL_CODE" });
      }
    }
    let referralCode = generateReferralCode(input.username);
    while (await tx.user.findUnique({ where: { referralCode } })) referralCode = generateReferralCode(input.username);
    const created = await tx.user.create({ data: {
      firstName: input.firstName, lastName: input.lastName, username: input.username,
      email: input.email, passwordHash, accountType: input.accountType as AccountType,
      status: AccountStatus.PENDING_VERIFICATION, referralCode, referredById: referrer?.id,
      termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION, signupIp: req.ip ?? null, // acceptedTerms is validated as literal true above
    }});
    if (referrer) await tx.referral.create({ data: { referrerId: referrer.id, referredUserId: created.id, referralCodeUsed: code, flagged: !!(referrer.signupIp && req.ip && referrer.signupIp === req.ip) } });
    return created;
  });
  const registrationEmailHourly = await sharedRateLimitHit(emailLimitKey("verification", user.email), 3, 60 * 60 * 1000);
  const registrationEmailDaily = await sharedRateLimitHit(`${emailLimitKey("verification", user.email)}:daily`, 10, 24 * 60 * 60 * 1000);
  if (registrationEmailHourly.allowed && registrationEmailDaily.allowed) {
    try { await sendVerificationEmail(user, await issueToken(prisma, user.id, "EMAIL_VERIFY")); } catch (e) { console.error("Could not issue verification email", e); }
  }
  await audit({ actorId: user.id, action: "AUTH_REGISTER", entityType: "User", entityId: user.id, ipAddress: req.ip, userAgent: req.get("user-agent"), details: { termsVersion: TERMS_VERSION } });
  return success(res, { id: user.id, username: user.username, email: user.email, accountType: user.accountType, status: user.status }, "Account created. Check your email to verify it.", 201);
});

const loginSchema = z.object({ identifier: z.string().trim().min(1), password: z.string().min(1), rememberMe: z.boolean().optional(), twoFactorCode: z.string().trim().max(32).optional(), captchaToken: z.string().optional() });
authRouter.post("/login", loginLimiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await prisma.user.findFirst({ where: { OR: [{ email: input.identifier.toLowerCase() }, { username: { equals: input.identifier, mode: "insensitive" } }] } });
  const ipKey = loginIpKeyFor(user, input.identifier, req.ip ?? "unknown");
  const accountKey = user ? accountCeilingKey(user.id) : null;
  const accountFailures = accountKey ? await persistentFailureCount(accountKey) : 0;
  if (user && loginRequiresCaptcha(accountFailures, 50) && !(await verifyCaptcha(input.captchaToken, req.ip))) {
    return failure(res, "Please complete the security check before signing in.", 400, "CAPTCHA_REQUIRED");
  }
  const ipLock = await persistentFailureCount(ipKey);
  if (ipLock >= 10) {
    const rows = await prisma.$queryRaw<Array<{ expiresAt: Date }>>`SELECT "expiresAt" FROM "LoginFailureBucket" WHERE "key" = ${ipKey}`;
    const retry = rows[0] ? Math.max(1, Math.ceil((rows[0].expiresAt.getTime() - Date.now()) / 1000)) : 60;
    res.setHeader("Retry-After", String(retry));
    return failure(res, "Too many failed sign-in attempts. Please wait a few minutes and try again.", 429, "LOGIN_LOCKED");
  }
  const passwordOk = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passwordOk) {
    await claimPersistentAttempt(ipKey, 10, 15 * 60 * 1000);
    if (user && accountKey) {
      await claimPersistentAttempt(accountKey, 50, 60 * 60 * 1000);
      if (await persistentFailureCount(accountKey) >= 50) {
        const alertLimit = await sharedRateLimitHit(`login-account-alert:${user.id}`, 1, 24 * 60 * 60 * 1000);
        if (alertLimit.allowed) await enqueueEmail({ to: user.email, subject: "Several failed sign-in attempts on your Boostora account", text: "Several unsuccessful sign-in attempts were made on your Boostora account. If this was not you, reset your password and contact support.", category: "SECURITY" }).catch(() => undefined);
      }
    }
    return failure(res, "Invalid username/email or password.", 401, "INVALID_CREDENTIALS");
  }
  await clearPersistentFailures(ipKey);
  if (user.status !== "ACTIVE" && user.status !== "RESTRICTED") {
    const states: Record<string, [string, string]> = {
      PENDING_VERIFICATION: user.emailVerifiedAt ? ["Your email is verified. Your account is waiting for Boostora activation.", "ACCOUNT_PENDING_ACTIVATION"] : ["Your account is waiting for email verification.", "ACCOUNT_PENDING_VERIFICATION"],
      SUSPENDED: ["Your account is suspended. Please contact support.", "ACCOUNT_SUSPENDED"],
      BANNED: ["Your account has been closed.", "ACCOUNT_BANNED"],
      DEACTIVATED: ["Your account is deactivated. Please contact support.", "ACCOUNT_DEACTIVATED"],
    };
    const [message, code] = states[user.status] ?? ["Your account is not active.", "ACCOUNT_NOT_ACTIVE"];
    return failure(res, message, 403, code);
  }
  if (!user.emailVerifiedAt) return failure(res, "Your account is waiting for verification.", 403, "ACCOUNT_PENDING_VERIFICATION");
  if (user.accountType === AccountType.ADMIN) {
    const twoFactor = await adminTwoFactorStatus(user.id);
    if (twoFactor.enabled) {
      if (!input.twoFactorCode) return failure(res, "Enter your administrator authenticator or backup code.", 401, "ADMIN_2FA_REQUIRED");
      const factorKey = adminTwoFactorKey(user.id, req.ip ?? "unknown");
      const factorLock = await persistentFailureCount(factorKey);
      if (factorLock >= 5) return failure(res, "Too many administrator verification attempts. Please wait before trying again.", 429, "ADMIN_2FA_LOCKED");
      if (!(await verifyAdminSecondFactor(user.id, input.twoFactorCode))) {
        await claimPersistentAttempt(factorKey, 5, 15 * 60 * 1000);
        const adminAccountKey = accountCeilingKey(user.id);
        await claimPersistentAttempt(adminAccountKey, 50, 60 * 60 * 1000);
        if (await persistentFailureCount(adminAccountKey) >= 50) {
          const alertLimit = await sharedRateLimitHit(`login-account-alert:${user.id}`, 1, 24 * 60 * 60 * 1000);
          if (alertLimit.allowed) await enqueueEmail({ to: user.email, subject: "Several failed sign-in attempts on your Boostora account", text: "Several unsuccessful sign-in attempts were made on your Boostora account. If this was not you, reset your password and contact support.", category: "SECURITY" }).catch(() => undefined);
        }
        return failure(res, "Enter a valid authenticator or unused backup code.", 401, "ADMIN_2FA_REQUIRED");
      }
      await clearPersistentFailures(factorKey);
      if (!/^\d{6}$/.test(input.twoFactorCode)) {
        await audit({ actorId: user.id, action: "ADMIN_2FA_BACKUP_CODE_USED", entityType: "User", entityId: user.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
        await prisma.$transaction(tx => notifyActiveAdmins(tx, { title: "Administrator backup code used", message: `Administrator @${user.username} used a one-time backup code to sign in. Review the administrator's recent activity.` })).catch(error => console.error("Backup-code alert failed", error instanceof Error ? error.message : "unknown error"));
      }
    }
  }
  const previousCookie = cookieSessionToken(req);
  if (previousCookie) await revokeSession(previousCookie);
  const { token } = await createSession({ userId: user.id, remember: !!input.rememberMe, ip: req.ip, userAgent: req.get("user-agent") });
  setSessionCookie(res, token, !!input.rememberMe);
  await notify(prisma, { userId: user.id, category: "SECURITY", title: "New sign-in", message: `Your account was signed in to from IP ${req.ip ?? "unknown"}. If this was not you, change your password and contact support.` });
  await audit({ actorId: user.id, action: "AUTH_LOGIN", entityType: "User", entityId: user.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
  return success(res, { user: { id: user.id, firstName: user.firstName, lastName: user.lastName, username: user.username, email: user.email, accountType: user.accountType, status: user.status } }, "Signed in.");
});

authRouter.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, select: { id: true, firstName: true, lastName: true, username: true, email: true, accountType: true, status: true, emailVerifiedAt: true, passwordSetupRequired: true, referralCode: true, createdAt: true } });
  return success(res, user);
});

// ---- signed-in security: change password, recent sign-ins
authRouter.post("/change-password", authenticate, passwordChangeLimiter, async (req, res) => {
  const input = z.object({ currentPassword: z.string().min(1).max(200).optional(), newPassword: passwordField }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, select: { id: true, passwordHash: true, passwordSetupRequired: true, accountType: true } });
  if (!user) return failure(res, "Account not found.", 404, "NOT_FOUND");
  // Only newly registered OAuth users may omit the current password. Once set, the normal
  // current-password check applies permanently; admins never use this first-time setup path.
  const firstPasswordSetup = user.passwordSetupRequired && user.accountType !== AccountType.ADMIN;
  if (!firstPasswordSetup) {
    if (!input.currentPassword || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) return failure(res, "Your current password is not correct.", 400, "WRONG_CURRENT_PASSWORD");
    if (await bcrypt.compare(input.newPassword, user.passwordHash)) return failure(res, "Choose a password that is different from your current one.", 400, "PASSWORD_UNCHANGED");
  }
  const passwordHash = await bcrypt.hash(input.newPassword, 12);
  await prisma.$transaction(async tx => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, passwordSetupRequired: false, passwordChangedAt: new Date() } });
    await notify(tx, { userId: user.id, category: "SECURITY", title: firstPasswordSetup ? "Password set" : "Password changed", message: firstPasswordSetup ? "A Boostora password was added to your Google account. If this was not you, contact support immediately." : "Your password was changed from your account settings. If this was not you, contact support immediately." });
  });
  await audit({ actorId: user.id, action: firstPasswordSetup ? "AUTH_PASSWORD_SET" : "AUTH_PASSWORD_CHANGED", entityType: "User", entityId: user.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
  await revokeAllSessions(user.id);
  const { token } = await createSession({ userId: user.id, remember: false, ip: req.ip, userAgent: req.get("user-agent") });
  setSessionCookie(res, token, false);
  return success(res, null, firstPasswordSetup ? "Password set. Your other devices have been signed out." : "Password changed. Your other devices have been signed out.");
});;

// Active browser sessions. Only the owning account can inspect or revoke them.
authRouter.get("/sessions", authenticate, async (req, res) => {
  const items = await prisma.authSession.findMany({ where: { userId: req.authUser!.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true, ipAddress: true, userAgent: true } });
  return success(res, { items: items.map(item => ({ ...item, isCurrent: item.id === req.authSessionId })) });
});

authRouter.delete("/sessions/:id", authenticate, async (req, res) => {
  const id = z.string().min(8).max(64).safeParse(req.params.id);
  if (!id.success) return failure(res, "Session not found.", 404, "SESSION_NOT_FOUND");
  const result = await prisma.authSession.updateMany({ where: { id: id.data, userId: req.authUser!.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (result.count !== 1) return failure(res, "Session not found or already ended.", 404, "SESSION_NOT_FOUND");
  if (id.data === req.authSessionId) clearSessionCookie(res);
  await audit({ actorId: req.authUser!.id, action: "AUTH_SESSION_REVOKED", entityType: "AuthSession", entityId: id.data, ipAddress: req.ip, userAgent: req.get("user-agent") });
  return success(res, null, "Session revoked.");
});

// Own recent sign-ins (from the audit log). Shows time, address and device only.
authRouter.get("/login-history", authenticate, async (req, res) => {
  const items = await prisma.auditLog.findMany({ where: { actorId: req.authUser!.id, action: "AUTH_LOGIN" }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, createdAt: true, ipAddress: true, userAgent: true } });
  return success(res, { items });
});


// Administrator TOTP enrollment. The secret is encrypted at rest and shown only once.
authRouter.post("/admin/2fa/enroll", authenticate, twoFactorEnrollLimiter, async (req, res) => {
  if (req.authUser!.accountType !== AccountType.ADMIN) return failure(res, "Administrator access is required.", 403, "FORBIDDEN");
  const current = await adminTwoFactorStatus(req.authUser!.id);
  if (current.enabled) return failure(res, "Administrator two-factor authentication is already enabled.", 409, "ADMIN_2FA_ALREADY_ENABLED");
  const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, select: { email: true } });
  if (!user) return failure(res, "Account not found.", 404, "NOT_FOUND");
  const enrollment = await beginAdminTwoFactor(req.authUser!.id, user.email);
  return success(res, enrollment, "Scan the authenticator setup URI, then confirm with a current code.");
});

authRouter.post("/admin/2fa/confirm", authenticate, twoFactorConfirmLimiter, async (req, res) => {
  if (req.authUser!.accountType !== AccountType.ADMIN) return failure(res, "Administrator access is required.", 403, "FORBIDDEN");
  const { code } = z.object({ code: z.string().trim().min(6).max(10) }).parse(req.body);
  const backupCodes = await confirmAdminTwoFactor(req.authUser!.id, code);
  if (!backupCodes) return failure(res, "The authenticator code is invalid or enrollment has already been completed.", 400, "INVALID_2FA_CODE");
  await audit({ actorId: req.authUser!.id, action: "ADMIN_2FA_ENABLED", entityType: "User", entityId: req.authUser!.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
  return success(res, { backupCodes }, "Two-factor authentication enabled. Save these backup codes now; they will not be shown again.");
});

authRouter.get("/admin/2fa/status", authenticate, async (req, res) => {
  if (req.authUser!.accountType !== AccountType.ADMIN) return failure(res, "Administrator access is required.", 403, "FORBIDDEN");
  return success(res, await adminTwoFactorStatus(req.authUser!.id));
});

authRouter.post("/admin/2fa/backup-codes", authenticate, twoFactorConfirmLimiter, async (req, res) => {
  if (req.authUser!.accountType !== AccountType.ADMIN) return failure(res, "Administrator access is required.", 403, "FORBIDDEN");
  const { currentPassword, code } = z.object({ currentPassword: z.string().min(1).max(200), code: z.string().trim().min(6).max(32) }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, select: { passwordHash: true } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) return failure(res, "Your current password is not correct.", 403, "WRONG_PASSWORD");
  if (!(await verifyAdminSecondFactor(req.authUser!.id, code))) return failure(res, "Enter a valid authenticator or unused backup code.", 401, "ADMIN_2FA_REQUIRED");
  const backupCodes = await rotateAdminBackupCodes(req.authUser!.id);
  if (!backupCodes) return failure(res, "Two-factor authentication is not enabled.", 409, "ADMIN_2FA_NOT_ENABLED");
  await audit({ actorId: req.authUser!.id, action: "ADMIN_2FA_BACKUP_CODES_ROTATED", entityType: "User", entityId: req.authUser!.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
  return success(res, { backupCodes }, "Backup codes regenerated. Previous codes are no longer valid.");
});

authRouter.post("/logout", authenticate, async (req, res) => {
  const cookieToken = cookieSessionToken(req);
  if (cookieToken) await revokeSession(cookieToken);
  await audit({ actorId: req.authUser!.id, action: "AUTH_LOGOUT", entityType: "User", entityId: req.authUser!.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
  clearSessionCookie(res);
  return success(res, null, "Signed out.");
});

// ---- username availability (registration screen)
authRouter.get("/username-available", lookupLimiter, async (req, res) => {
  const username = z.string().trim().regex(USERNAME_PATTERN).safeParse(req.query.username);
  if (!username.success) return success(res, { available: false, reason: "INVALID" });
  const taken = await prisma.user.findFirst({ where: { username: { equals: username.data, mode: "insensitive" } }, select: { id: true } });
  return success(res, { available: !taken, reason: taken ? "TAKEN" : null });
});

// ---- email verification
const tokenSchema = z.object({ token: z.string().min(20).max(200) });
authRouter.post("/verify-email", tokenLimiter, async (req, res) => {
  const { token } = tokenSchema.parse(req.body);
  const out = await prisma.$transaction(async tx => {
    const rec = await tx.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!rec || rec.type !== "EMAIL_VERIFY" || !tokenUsable(rec)) throw failToken("This verification link is invalid or has expired.", "INVALID_OR_EXPIRED_TOKEN");
    const claimed = await tx.authToken.updateMany({ where: { id: rec.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw failToken("This verification link has already been used.", "INVALID_OR_EXPIRED_TOKEN");
    const user = await tx.user.findUniqueOrThrow({ where: { id: rec.userId }, select: { id: true, status: true, emailVerifiedAt: true } });
    // Only a pending account becomes active. A suspended or banned account stays as it is; verifying an email never lifts an admin decision.
    await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: user.emailVerifiedAt ?? new Date(), ...(user.status === "PENDING_VERIFICATION" ? { status: AccountStatus.ACTIVE } : {}) } });
    await notify(tx, { userId: user.id, category: "ACCOUNT", title: "Email verified", message: "Your email is verified." });
    return { userId: user.id, status: user.status === "PENDING_VERIFICATION" ? "ACTIVE" : user.status };
  });
  await audit({ actorId: out.userId, action: "AUTH_EMAIL_VERIFIED", entityType: "User", entityId: out.userId, ipAddress: req.ip, userAgent: req.get("user-agent") });
  return success(res, { status: out.status }, "Email verified.");
});

const emailOnly = z.object({ email: z.string().trim().email().max(160).transform(v => v.toLowerCase()) });
const GENERIC = "If that email belongs to a Boostora account, we have sent a message to it.";

authRouter.post("/resend-verification", emailLimiter, async (req, res) => {
  const { email, captchaToken } = emailOnly.extend({ captchaToken: z.string().optional() }).parse(req.body);
  if (!(await verifyCaptcha(captchaToken, req.ip))) return failure(res, "Please complete the security check and try again.", 400, "CAPTCHA_FAILED");
  const hourly = await sharedRateLimitHit(emailLimitKey("verification", email), 3, 60 * 60 * 1000);
  const daily = await sharedRateLimitHit(`${emailLimitKey("verification", email)}:daily`, 10, 24 * 60 * 60 * 1000);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && user.status === "PENDING_VERIFICATION" && !user.emailVerifiedAt && hourly.allowed && daily.allowed) {
    try { await sendVerificationEmail(user, await issueToken(prisma, user.id, "EMAIL_VERIFY")); } catch (e) { console.error("resend-verification failed", e); }
  }
  return success(res, null, GENERIC); // same answer whether or not the account exists
});

// ---- password reset
authRouter.post("/forgot-password", emailLimiter, async (req, res) => {
  const { email, captchaToken } = emailOnly.extend({ captchaToken: z.string().optional() }).parse(req.body);
  if (!(await verifyCaptcha(captchaToken, req.ip))) return failure(res, "Please complete the security check and try again.", 400, "CAPTCHA_FAILED");
  const hourly = await sharedRateLimitHit(emailLimitKey("password-reset", email), 3, 60 * 60 * 1000);
  const daily = await sharedRateLimitHit(`${emailLimitKey("password-reset", email)}:daily`, 10, 24 * 60 * 60 * 1000);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && user.status !== "BANNED" && hourly.allowed && daily.allowed) {
    try {
      await sendPasswordResetEmail(user, await issueToken(prisma, user.id, "PASSWORD_RESET"));
      await audit({ actorId: user.id, action: "AUTH_PASSWORD_RESET_REQUESTED", entityType: "User", entityId: user.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
    } catch (e) { console.error("forgot-password failed", e); }
  }
  return success(res, null, GENERIC);
});

authRouter.post("/reset-password", tokenLimiter, async (req, res) => {
  const { token, password } = z.object({ token: z.string().min(20).max(200), password: passwordField }).parse(req.body);
  const passwordHash = await bcrypt.hash(password, 12);
  const userId = await prisma.$transaction(async tx => {
    const rec = await tx.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!rec || rec.type !== "PASSWORD_RESET" || !tokenUsable(rec)) throw failToken("This reset link is invalid or has expired. Ask for a new one.", "INVALID_OR_EXPIRED_TOKEN");
    const claimed = await tx.authToken.updateMany({ where: { id: rec.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw failToken("This reset link has already been used.", "INVALID_OR_EXPIRED_TOKEN");
    await tx.user.update({ where: { id: rec.userId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await notify(tx, { userId: rec.userId, category: "SECURITY", title: "Password changed", message: "Your password was changed. If this was not you, contact support immediately." });
    return rec.userId;
  });
  await revokeAllSessions(userId);
  await clearPersistentFailures(accountLoginKey(userId));
  await clearPersistentFailures(accountCeilingKey(userId)); // the reset link proves ownership, so account-level CAPTCHA escalation ends here
  await audit({ actorId: userId, action: "AUTH_PASSWORD_RESET", entityType: "User", entityId: userId, ipAddress: req.ip, userAgent: req.get("user-agent") });
  return success(res, null, "Password changed. You can sign in now.");
});
