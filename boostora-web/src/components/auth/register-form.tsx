"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { ApiError } from "@/lib/api";
import { EMAIL_DELIVERY_ON, GOOGLE_SIGNIN_ON, checkUsername, register } from "@/lib/auth";
import { passwordChecks, validateEmail, validateName, validatePassword, validateUsername } from "@/lib/validation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { AccountTypePicker, type AccountChoice } from "./account-type-picker";
import { GuestOnly } from "./route-guards";
import { PasswordChecklist } from "./password-checklist";
import { PasswordInput } from "./password-input";
import { ResendVerification } from "./resend-verification";
import { Turnstile, TURNSTILE_ENABLED } from "@/components/security/turnstile";

type Fields = { firstName: string; lastName: string; username: string; email: string; password: string; confirm: string; referralCode: string; terms: boolean };
type Errors = Partial<Record<keyof Fields, string>>;
type Avail = "idle" | "checking" | "available" | "taken" | "invalid" | "error";

export function RegisterForm() {
  return <GuestOnly><Inner /></GuestOnly>;
}

function Inner() {
  const params = useSearchParams();
  const fromUrl = params.get("type")?.toUpperCase();
  const googleReason = params.get("google");
  const [type, setType] = React.useState<AccountChoice | null>(fromUrl === "EARNER" || fromUrl === "ADVERTISER" ? fromUrl : null);
  const [step, setStep] = React.useState<"type" | "details" | "done">(type ? "details" : "type");
  const [f, setF] = React.useState<Fields>({ firstName: "", lastName: "", username: "", email: "", password: "", confirm: "", referralCode: params.get("ref") ?? "", terms: false });
  const [errors, setErrors] = React.useState<Errors>({});
  const [formError, setFormError] = React.useState<string>();
  const [loading, setLoading] = React.useState(false);
  const [captchaToken, setCaptchaToken] = React.useState("");
  const setCaptcha = React.useCallback((token: string) => setCaptchaToken(token), []);
  const [avail, setAvail] = React.useState<Avail>("idle");
  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => { setF(s => ({ ...s, [k]: v })); setErrors(e => ({ ...e, [k]: undefined })); };

  // Username availability: wait for a pause in typing, and ignore answers that arrive late for an older value.
  React.useEffect(() => {
    const u = f.username.trim();
    if (!u) { setAvail("idle"); return; }
    if (validateUsername(u)) { setAvail("invalid"); return; }
    setAvail("checking");
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      try { const r = await checkUsername(u, ctrl.signal); setAvail(r.available ? "available" : "taken"); }
      catch (e) { if ((e as Error).name !== "AbortError") setAvail("error"); }
    }, 500);
    return () => { window.clearTimeout(t); ctrl.abort(); };
  }, [f.username]);

  if (googleReason === "pending") return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-full bg-success/10 text-success"><CheckCircle2 className="h-6 w-6" aria-hidden /></span><p className="text-title font-semibold">Google email verified</p></div>
      <Alert tone="warning" title="Waiting for account activation">Your Google email is verified, so you do not need a separate email link. The Boostora team still needs to activate your new earner or advertiser account before you can use the platform.</Alert>
      <Button asChild variant="outline" block><Link href="/login">Go to sign in</Link></Button>
    </div>
  );

  function validate(): Errors {
    return {
      firstName: validateName(f.firstName, "First name") ?? undefined, lastName: validateName(f.lastName, "Last name") ?? undefined,
      username: validateUsername(f.username) ?? (avail === "taken" ? "That username is taken." : undefined),
      email: validateEmail(f.email) ?? undefined, password: validatePassword(f.password) ?? undefined,
      confirm: f.confirm === f.password ? undefined : "Passwords do not match.",
      terms: f.terms ? undefined : "You need to accept the terms to continue.",
    };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate(); setErrors(errs); setFormError(undefined);
    if (Object.values(errs).some(Boolean) || !type) return;
    setLoading(true);
    try {
      await register({ firstName: f.firstName.trim(), lastName: f.lastName.trim(), username: f.username.trim(), email: f.email.trim(), password: f.password, accountType: type, referralCode: f.referralCode.trim() || undefined, acceptedTerms: true, captchaToken });
      setStep("done");
    } catch (err) {
      if (!(err instanceof ApiError)) return setFormError("Something went wrong. Please try again.");
      if (err.fieldErrors) { const m: Errors = {}; for (const k of Object.keys(f) as (keyof Fields)[]) { const msg = err.fieldError(k === "terms" ? "acceptedTerms" : k); if (msg) m[k] = msg; } setErrors(m); }
      if (err.code === "INVALID_REFERRAL_CODE") setErrors(s => ({ ...s, referralCode: "That referral code is not valid." }));
      else if (err.code === "ACCOUNT_CREATE_FAILED") setFormError("Could not create the account. If you already have an account, try signing in or resetting your password.");
      else if (err.code === "USERNAME_TAKEN") setErrors(s => ({ ...s, username: "That username is already in use." }));
      else if (err.code === "CAPTCHA_FAILED") setFormError("Complete the security check and try again.");
      else if (err.code === "RATE_LIMITED") setFormError("Too many sign-up attempts. Please wait a while and try again.");
      else if (!err.fieldErrors) setFormError(err.message);
    } finally { setLoading(false); }
  }

  if (step === "type") return (
    <div className="space-y-5">
      <AccountTypePicker value={type} onChange={setType} />
      <Button size="lg" block disabled={!type} onClick={() => setStep("details")}>Continue</Button>
      <p className="text-center text-body text-muted-foreground">Already have an account? <Link href="/login" className="font-semibold text-brand-link">Sign in</Link></p>
    </div>
  );

  if (step === "done") return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-full bg-success/10 text-success"><CheckCircle2 className="h-6 w-6" aria-hidden /></span><p className="text-title font-semibold">Account created</p></div>
      {EMAIL_DELIVERY_ON
        ? <Alert tone="info" title="Check your email">We sent a verification link to {f.email.trim()}. Open it to activate your account. It works for 24 hours.</Alert>
        : <Alert tone="warning" title="Waiting for activation">Email delivery is not switched on yet, so no message was sent. The Boostora team activates new accounts by hand; you can sign in once yours is active.</Alert>}
      {EMAIL_DELIVERY_ON && <div className="border-t border-border pt-4"><p className="mb-2 text-small text-muted-foreground">Did not get it?</p><ResendVerification initialEmail={f.email.trim()} /></div>}
      <Button asChild variant="outline" block><Link href="/login">Go to sign in</Link></Button>
    </div>
  );

  const hint = { idle: undefined, checking: "Checking…", available: "Username is available", taken: undefined, invalid: undefined, error: "Could not check right now. We will check again when you submit." }[avail];
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl bg-brand-pale px-3.5 py-2.5 text-small">
        <span>Signing up as <b>{type === "EARNER" ? "an Earner" : "an Advertiser"}</b></span>
        <button type="button" className="font-semibold text-brand-link" onClick={() => setStep("type")}>Change</button>
      </div>
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <Field id="firstName" label="First name" error={errors.firstName}><Input id="firstName" autoComplete="given-name" value={f.firstName} onChange={e => set("firstName", e.target.value)} aria-invalid={!!errors.firstName} aria-describedby={errors.firstName ? "firstName-error" : undefined} /></Field>
        <Field id="lastName" label="Last name" error={errors.lastName}><Input id="lastName" autoComplete="family-name" value={f.lastName} onChange={e => set("lastName", e.target.value)} aria-invalid={!!errors.lastName} aria-describedby={errors.lastName ? "lastName-error" : undefined} /></Field>
      </div>
      <div>
        <Field id="username" label="Username" error={errors.username ?? (avail === "taken" ? "That username is taken." : avail === "invalid" && f.username ? "Use 3–24 letters, numbers or underscores." : undefined)} hint="3–24 letters, numbers or underscores">
          <div className="relative">
            <Input id="username" autoComplete="username" autoCapitalize="none" value={f.username} onChange={e => set("username", e.target.value)} aria-invalid={!!errors.username || avail === "taken"} aria-describedby="username-status" className="pr-10" />
            <span className="absolute right-3 top-1/2 -translate-y-1/2" aria-hidden>
              {avail === "checking" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              {avail === "available" && <CheckCircle2 className="h-4 w-4 text-success" />}
              {avail === "taken" && <XCircle className="h-4 w-4 text-error" />}
            </span>
          </div>
        </Field>
        <p id="username-status" className={`mt-1 text-meta ${avail === "available" ? "text-success" : "text-muted-foreground"}`} aria-live="polite">{hint}</p>
      </div>
      <Field id="email" label="Email" error={errors.email}><Input id="email" type="email" autoComplete="email" value={f.email} onChange={e => set("email", e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-error" : undefined} /></Field>
      <div>
        <Field id="password" label="Password" error={errors.password}><PasswordInput id="password" autoComplete="new-password" value={f.password} onChange={e => set("password", e.target.value)} aria-invalid={!!errors.password} aria-describedby={errors.password ? "password-error" : undefined} /></Field>
        {f.password && passwordChecks(f.password).some(c => !c.ok) && <PasswordChecklist password={f.password} />}
      </div>
      <Field id="confirm" label="Confirm password" error={errors.confirm}><PasswordInput id="confirm" autoComplete="new-password" value={f.confirm} onChange={e => set("confirm", e.target.value)} aria-invalid={!!errors.confirm} aria-describedby={errors.confirm ? "confirm-error" : undefined} /></Field>
      <Field id="referralCode" label="Referral code (optional)" error={errors.referralCode}><Input id="referralCode" autoCapitalize="characters" value={f.referralCode} onChange={e => set("referralCode", e.target.value)} aria-invalid={!!errors.referralCode} aria-describedby={errors.referralCode ? "referralCode-error" : undefined} /></Field>
      <div>
        <label className="flex items-start gap-2.5 text-small"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-green" checked={f.terms} onChange={e => set("terms", e.target.checked)} aria-invalid={!!errors.terms} /><span>I agree to the Boostora Terms and Conditions and Privacy Policy.</span></label>
        {errors.terms && <p role="alert" className="mt-1 text-meta text-error">{errors.terms}</p>}
      </div>
      <Turnstile onToken={setCaptcha} />
      {GOOGLE_SIGNIN_ON && <Button type="button" size="lg" variant="outline" block disabled={!f.terms || !type || loading} onClick={() => {
        const q = new URLSearchParams({ intent: "register", type: type ?? "EARNER", acceptedTerms: "true" });
        if (f.referralCode.trim()) q.set("ref", f.referralCode.trim());
        window.location.assign("/api/auth/google/start?" + q.toString());
      }}><span className="mr-2 font-bold text-base">G</span>Continue with Google</Button>}
      <Button type="submit" size="lg" block loading={loading} disabled={TURNSTILE_ENABLED && !captchaToken}>Create account</Button>
      <p className="text-center text-body text-muted-foreground">Already have an account? <Link href="/login" className="font-semibold text-brand-link">Sign in</Link></p>
    </form>
  );
}
