"use client";
import * as React from "react";
import { ApiError } from "@/lib/api";
import { resendVerification } from "@/lib/auth";
import { validateEmail } from "@/lib/validation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Turnstile, TURNSTILE_ENABLED } from "@/components/security/turnstile";

/** Asks for a new verification link. The API answers the same way whether or not the email has an account. */
export function ResendVerification({ initialEmail = "" }: { initialEmail?: string }) {
  const [email, setEmail] = React.useState(initialEmail);
  const [error, setError] = React.useState<string>();
  const [state, setState] = React.useState<"idle" | "sending" | "sent">("idle");
  const [captchaToken, setCaptchaToken] = React.useState("");
  const setCaptcha = React.useCallback((token: string) => setCaptchaToken(token), []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateEmail(email); if (v) { setError(v); return; }
    setError(undefined); setState("sending");
    try { await resendVerification(email.trim(), captchaToken); setState("sent"); }
    catch (err) { setState("idle"); setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again."); }
  }
  if (state === "sent") return <Alert tone="success" title="Check your email">If that address belongs to an account waiting for verification, we have sent a new link.</Alert>;
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <Field id="resend-email" label="Email address" error={error}><Input id="resend-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "resend-email-error" : undefined} /></Field>
      <Turnstile onToken={setCaptcha} />
      <Button type="submit" variant="outline" block loading={state === "sending"} disabled={TURNSTILE_ENABLED && !captchaToken}>Send a new link</Button>
    </form>
  );
}
