import { Router, type Request, type Response } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { AccountStatus, AccountType } from "@prisma/client";
import { z } from "zod";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { rateLimit } from "../lib/rate-limit";
import { generateReferralCode, normalizeReferralCode } from "../lib/pure";
import { TERMS_VERSION } from "../lib/terms";
import { audit } from "../services/audit";
import { createSession, setSessionCookie, cookieSessionToken, revokeSession } from "../services/sessions";

export const googleAuthRouter = Router();
const stateCookie = "boostora_google_oauth";
type OAuthState = { nonce: string; intent: "login" | "register"; accountType?: "EARNER" | "ADVERTISER"; referralCode?: string; acceptedTerms?: true; expiresAt: number };
const callbackUrl = () => env.FRONTEND_ORIGIN.replace(/\/$/, "") + "/api/auth/google/callback";
const signState = (value: string) => createHmac("sha256", env.GOOGLE_CLIENT_SECRET).update(value).digest("base64url");
function readState(req: Request): OAuthState | null {
  const pair = (req.headers.cookie ?? "").split(";").map(v => v.trim()).find(v => v.startsWith(stateCookie + "="));
  if (!pair) return null;
  let raw = ""; try { raw = decodeURIComponent(pair.slice(stateCookie.length + 1)); } catch { return null; }
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(signState(payload)), actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try { const state = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthState; return state.expiresAt > Date.now() ? state : null; } catch { return null; }
}
function redirectFailure(res: Response, reason: string) {
  return res.redirect(env.FRONTEND_ORIGIN.replace(/\/$/, "") + "/login?google=" + encodeURIComponent(reason));
}

googleAuthRouter.get("/start", rateLimit({ name: "google-oauth-start", max: 20, windowMs: 15 * 60_000 }), (req, res) => {
  if (!env.GOOGLE_CLIENT_ID.trim() || !env.GOOGLE_CLIENT_SECRET.trim()) return redirectFailure(res, "unavailable");
  const parsed = z.object({ intent: z.enum(["login", "register"]).default("login"), type: z.enum(["EARNER", "ADVERTISER"]).optional(), ref: z.string().trim().max(24).optional(), acceptedTerms: z.literal("true").optional() }).safeParse(req.query);
  if (!parsed.success) return redirectFailure(res, "invalid-request");
  const input = parsed.data;
  if (input.intent === "register" && (!input.type || input.acceptedTerms !== "true")) return redirectFailure(res, "terms-required");
  const state: OAuthState = { nonce: randomBytes(24).toString("base64url"), intent: input.intent, ...(input.type ? { accountType: input.type } : {}), ...(input.ref ? { referralCode: input.ref } : {}), ...(input.acceptedTerms === "true" ? { acceptedTerms: true } : {}), expiresAt: Date.now() + 10 * 60_000 };
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  res.cookie(stateCookie, payload + "." + signState(payload), { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax", path: "/api/auth/google", maxAge: 10 * 60_000 });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID); url.searchParams.set("redirect_uri", callbackUrl());
  url.searchParams.set("response_type", "code"); url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state.nonce); url.searchParams.set("prompt", "select_account");
  return res.redirect(url.toString());
});

googleAuthRouter.get("/callback", rateLimit({ name: "google-oauth-callback", max: 30, windowMs: 15 * 60_000 }), async (req, res) => {
  const state = readState(req);
  res.clearCookie(stateCookie, { httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax", path: "/api/auth/google" });
  if (!state || typeof req.query.state !== "string" || req.query.state !== state.nonce || typeof req.query.code !== "string") return redirectFailure(res, "state-invalid");
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ code: req.query.code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: callbackUrl(), grant_type: "authorization_code" }), signal: AbortSignal.timeout(12_000) });
    const token = await tokenResponse.json().catch(() => ({})) as { access_token?: string };
    if (!tokenResponse.ok || !token.access_token) return redirectFailure(res, "verification-failed");
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + token.access_token, Accept: "application/json" }, signal: AbortSignal.timeout(12_000) });
    const profile = await profileResponse.json().catch(() => ({})) as { sub?: string; email?: string; email_verified?: boolean; given_name?: string; family_name?: string; name?: string };
    if (!profileResponse.ok || !profile.sub || !profile.email || profile.email_verified !== true) return redirectFailure(res, "email-unverified");
    const email = profile.email.trim().toLowerCase();
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      if (state.intent !== "register" || !state.accountType || !state.acceptedTerms) return redirectFailure(res, "not-found");
      const referralCode = normalizeReferralCode(state.referralCode);
      const referrer = referralCode ? await prisma.user.findUnique({ where: { referralCode } }) : null;
      if (referralCode && (!referrer || referrer.status !== AccountStatus.ACTIVE || referrer.accountType === AccountType.ADMIN)) return redirectFailure(res, "invalid-referral");
      const base = (email.split("@")[0] ?? "user").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 18);
      const usernameBase = base.length >= 3 ? base : "user";
      let username = usernameBase;
      while (await prisma.user.findFirst({ where: { username: { equals: username, mode: "insensitive" } } })) username = (usernameBase.slice(0, 18) + randomBytes(2).toString("hex")).slice(0, 24);
      let newReferralCode = generateReferralCode(username);
      while (await prisma.user.findUnique({ where: { referralCode: newReferralCode } })) newReferralCode = generateReferralCode(username);
      const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 12);
      user = await prisma.$transaction(async tx => {
        if (referrer) {
          await tx.$queryRawUnsafe('SELECT id FROM "User" WHERE id = $1 FOR UPDATE', referrer.id);
          const current = await tx.user.findUnique({ where: { id: referrer.id }, select: { status: true, accountType: true } });
          if (!current || current.status !== AccountStatus.ACTIVE || current.accountType === AccountType.ADMIN) throw new Error("INVALID_REFERRAL_CODE");
        }
        const created = await tx.user.create({ data: { firstName: (profile.given_name || profile.name?.split(" ")[0] || "Google").slice(0, 60), lastName: (profile.family_name || profile.name?.split(" ").slice(1).join(" ") || "User").slice(0, 60), username, email, googleId: profile.sub, passwordHash, passwordSetupRequired: true, accountType: state.accountType!, status: AccountStatus.ACTIVE, emailVerifiedAt: new Date(), referralCode: newReferralCode, referredById: referrer?.id ?? null, termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION, signupIp: req.ip ?? null } });
        if (referrer) await tx.referral.create({ data: { referrerId: referrer.id, referredUserId: created.id, referralCodeUsed: referralCode!, flagged: !!(referrer.signupIp && req.ip && referrer.signupIp === req.ip) } });
        return created;
      });
      const session = await createSession({ userId: user.id, remember: false, ip: req.ip, userAgent: req.get("user-agent") });
      setSessionCookie(res, session.token, false);
      await audit({ actorId: user.id, action: "AUTH_GOOGLE_REGISTER", entityType: "User", entityId: user.id, ipAddress: req.ip, userAgent: req.get("user-agent"), details: { emailVerifiedBy: "google", accountActivatedImmediately: true, termsVersion: TERMS_VERSION } });
      return res.redirect(env.FRONTEND_ORIGIN.replace(/\/$/, "") + "/login?google=success");
    }
    // Google identity can verify a mailbox, but cannot bypass admin 2FA or overwrite another linked Google identity.
    if (user.accountType === AccountType.ADMIN) return redirectFailure(res, "admin-2fa");
    if (user.googleId && user.googleId !== profile.sub) return redirectFailure(res, "identity-conflict");
    if (!user.googleId || !user.emailVerifiedAt) user = await prisma.user.update({ where: { id: user.id }, data: { googleId: profile.sub, emailVerifiedAt: user.emailVerifiedAt ?? new Date() } });
    if (user.status !== AccountStatus.ACTIVE && user.status !== AccountStatus.RESTRICTED) return redirectFailure(res, user.status === AccountStatus.PENDING_VERIFICATION ? "pending-activation" : "inactive");
    const previous = cookieSessionToken(req); if (previous) await revokeSession(previous);
    const session = await createSession({ userId: user.id, remember: false, ip: req.ip, userAgent: req.get("user-agent") });
    setSessionCookie(res, session.token, false);
    await audit({ actorId: user.id, action: "AUTH_GOOGLE_LOGIN", entityType: "User", entityId: user.id, ipAddress: req.ip, userAgent: req.get("user-agent") });
    return res.redirect(env.FRONTEND_ORIGIN.replace(/\/$/, "") + "/login?google=success");
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_REFERRAL_CODE") return redirectFailure(res, "invalid-referral");
    console.error("Google OAuth callback failed:", error instanceof Error ? error.message : "unknown error");
    return redirectFailure(res, "failed");
  }
});
