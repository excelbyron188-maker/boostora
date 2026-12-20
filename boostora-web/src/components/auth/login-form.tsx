"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import { GOOGLE_SIGNIN_ON, login } from "@/lib/auth";
import { safeNext } from "@/lib/auth-paths";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { AccountStateNotice, BLOCKED_CODES, type BlockedState } from "./account-state-notice";
import { GuestOnly } from "./route-guards";
import { PasswordInput } from "./password-input";
import { ResendVerification } from "./resend-verification";
import { useSession } from "./session-provider";
import { Turnstile } from "@/components/security/turnstile";

const REASONS: Record<string, string> = {
  expired: "Your session has ended. Please sign in again.",
  inactive: "Your account is no longer active, so you were signed out. Contact Boostora support if you think this is a mistake.",
  reset: "Your password was changed. Sign in with the new one.",
  verified: "Your email is verified. Sign in to continue.",
};

export function LoginForm() {
  return <GuestOnly><Inner /></GuestOnly>;
}

function Inner() {
  const router = useRouter();
  const params = useSearchParams();
  const { signIn } = useSession();
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [twoFactorCode, setTwoFactorCode] = React.useState("");
  const [remember, setRemember] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<{ identifier?: string; password?: string }>({});
  const [formError, setFormError] = React.useState<string>();
  const [blocked, setBlocked] = React.useState<BlockedState>();
  const [loading, setLoading] = React.useState(false);
  const [captchaRequired, setCaptchaRequired] = React.useState(false);
  const [captchaToken, setCaptchaToken] = React.useState("");
  const setCaptcha = React.useCallback((token: string) => setCaptchaToken(token), []);
  const reason = params.get("reason");
  const googleReason = params.get("google");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = { identifier: identifier.trim() ? undefined : "Enter your username or email.", password: password ? undefined : "Enter your password." };
    setFieldErrors(errs); setFormError(undefined); setBlocked(undefined);
    if (errs.identifier || errs.password) return;
    setLoading(true);
    try {
      const user = await login({ identifier: identifier.trim(), password, rememberMe: remember, ...(twoFactorCode.trim() ? { twoFactorCode: twoFactorCode.trim() } : {}), ...(captchaToken ? { captchaToken } : {}) });
      signIn(user);
      router.replace(safeNext(params.get("next"), user.accountType));
    } catch (err) {
      setLoading(false);
      if (!(err instanceof ApiError)) return setFormError("Something went wrong. Please try again.");
      if ((BLOCKED_CODES as string[]).includes(err.code)) return setBlocked(err.code as BlockedState);
      if (err.code === "INVALID_CREDENTIALS") return setFormError("That username/email or password is not correct.");
      if (err.code === "CAPTCHA_REQUIRED") { setCaptchaRequired(true); setCaptchaToken(""); return setFormError("Complete the security check, then sign in again."); }
      if (err.code === "ADMIN_2FA_REQUIRED") return setFormError("Enter a valid administrator authenticator or unused backup code.");
      if (err.code === "ADMIN_2FA_LOCKED") return setFormError("Too many verification attempts. Wait before trying again.");
      if (err.code === "ADMIN_2FA_SETUP_REQUIRED") return setFormError("Administrator two-factor authentication is required. Contact the platform owner to complete enrollment.");
      if (err.code === "RATE_LIMITED") return setFormError("Too many attempts. Please wait a few minutes and try again.");
      setFormError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {reason && REASONS[reason] && <Alert tone={reason === "inactive" ? "warning" : "info"}>{REASONS[reason]}</Alert>}
      {googleReason === "pending-activation" && <Alert tone="warning" title="Account awaiting activation">Google verified your email, but your Boostora account still needs platform activation. Please wait for the Boostora team.</Alert>}
      {googleReason === "admin-2fa" && <Alert tone="warning">Administrator accounts must use the normal sign-in process and complete administrator two-factor authentication.</Alert>}
      {googleReason === "not-found" && <Alert tone="info">No Boostora account is linked to that Google email yet. Create an account first, then choose Google sign-in.</Alert>}
      {googleReason && !["pending-activation", "admin-2fa", "not-found", "success"].includes(googleReason) && <Alert tone="error">Google sign-in could not be completed. Please try again or use your email and password.</Alert>}
      {formError && <Alert tone="error">{formError}</Alert>}
      {blocked && <AccountStateNotice state={blocked} />}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id="identifier" label="Username or email" error={fieldErrors.identifier}>
          <Input id="identifier" autoComplete="username" autoCapitalize="none" value={identifier} onChange={e => setIdentifier(e.target.value)} aria-invalid={!!fieldErrors.identifier} aria-describedby={fieldErrors.identifier ? "identifier-error" : undefined} />
        </Field>
        <Field id="password" label="Password" error={fieldErrors.password}>
          <PasswordInput id="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} aria-invalid={!!fieldErrors.password} aria-describedby={fieldErrors.password ? "password-error" : undefined} />
        </Field>
        <Field id="admin-2fa-code" label="Administrator verification code (if enabled)">
          <Input id="admin-2fa-code" inputMode="numeric" autoComplete="one-time-code" value={twoFactorCode} onChange={e => setTwoFactorCode(e.target.value)} placeholder="6-digit code or backup code" />
        </Field>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-small"><input type="checkbox" className="h-4 w-4 accent-brand-green" checked={remember} onChange={e => setRemember(e.target.checked)} />Remember me</label>
          <Link href="/forgot-password" className="text-small font-semibold text-brand-link">Forgot password?</Link>
        </div>
        {captchaRequired && <Turnstile onToken={setCaptcha} />}
        <Button type="submit" size="lg" block loading={loading} disabled={captchaRequired && !captchaToken}>Sign in</Button>
      </form>
      {blocked === "ACCOUNT_PENDING_VERIFICATION" && (
        <div className="border-t border-border pt-4"><ResendVerification initialEmail={identifier.includes("@") ? identifier.trim() : ""} /></div>
      )}
      {GOOGLE_SIGNIN_ON && <>
        <div className="relative py-1"><div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div><div className="relative flex justify-center"><span className="bg-card px-3 text-meta text-muted-foreground">OR</span></div></div>
        <Button asChild size="lg" variant="outline" block><a href="/api/auth/google/start?intent=login"><span className="mr-2 font-bold text-base">G</span>Continue with Google</a></Button>
      </>}
      <p className="text-center text-body text-muted-foreground">New to Boostora? <Link href="/register" className="font-semibold text-brand-link">Create an account</Link></p>
    </div>
  );
}
