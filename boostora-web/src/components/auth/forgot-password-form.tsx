"use client";
import * as React from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api";
import { EMAIL_DELIVERY_ON, forgotPassword } from "@/lib/auth";
import { validateEmail } from "@/lib/validation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Turnstile, TURNSTILE_ENABLED } from "@/components/security/turnstile";

export function ForgotPasswordForm() {
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string>();
  const [state, setState] = React.useState<"idle" | "sending" | "sent">("idle");
  const [captchaToken, setCaptchaToken] = React.useState("");
  const setCaptcha = React.useCallback((token: string) => setCaptchaToken(token), []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateEmail(email); if (v) { setError(v); return; }
    setError(undefined); setState("sending");
    try { await forgotPassword(email.trim(), captchaToken); setState("sent"); }
    catch (err) { setState("idle"); setError(err instanceof ApiError ? (err.code === "RATE_LIMITED" ? "Too many requests. Please wait a while and try again." : err.message) : "Something went wrong. Please try again."); }
  }
  if (state === "sent") return (
    <div className="space-y-4">
      <Alert tone="success" title="Request received">If that email belongs to a Boostora account, a reset link is on its way. The link works for 1 hour.</Alert>
      {!EMAIL_DELIVERY_ON && <Alert tone="warning">Email delivery is not switched on yet, so no message can be delivered. Please contact Boostora support to reset your password.</Alert>}
      <Button asChild variant="outline" block><Link href="/login">Back to sign in</Link></Button>
    </div>
  );
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <Field id="email" label="Email" error={undefined}><Input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
      <Turnstile onToken={setCaptcha} />
      <Button type="submit" size="lg" block loading={state === "sending"} disabled={TURNSTILE_ENABLED && !captchaToken}>Send reset link</Button>
      <p className="text-center text-body"><Link href="/login" className="font-semibold text-brand-link">Back to sign in</Link></p>
    </form>
  );
}
