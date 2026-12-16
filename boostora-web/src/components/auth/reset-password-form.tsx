"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import { resetPassword } from "@/lib/auth";
import { passwordChecks, validatePassword } from "@/lib/validation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { PasswordChecklist } from "./password-checklist";
import { PasswordInput } from "./password-input";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [errors, setErrors] = React.useState<{ password?: string; confirm?: string }>({});
  const [formError, setFormError] = React.useState<string>();
  const [linkBad, setLinkBad] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  if (!token || linkBad) return (
    <div className="space-y-4">
      <Alert tone="error" title="This link cannot be used">The reset link is missing, invalid, already used or expired.</Alert>
      <Button asChild block><Link href="/forgot-password">Ask for a new link</Link></Button>
    </div>
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = { password: validatePassword(password) ?? undefined, confirm: confirm === password ? undefined : "Passwords do not match." };
    setErrors(errs); setFormError(undefined);
    if (errs.password || errs.confirm) return;
    setLoading(true);
    try { await resetPassword(token!, password); router.replace("/login?reason=reset"); }
    catch (err) {
      setLoading(false);
      if (err instanceof ApiError && err.code === "INVALID_OR_EXPIRED_TOKEN") return setLinkBad(true);
      if (err instanceof ApiError && err.fieldError("password")) return setErrors({ password: err.fieldError("password") });
      setFormError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    }
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div>
        <Field id="password" label="New password" error={errors.password}><PasswordInput id="password" autoComplete="new-password" value={password} onChange={e => { setPassword(e.target.value); setErrors(s => ({ ...s, password: undefined })); }} aria-invalid={!!errors.password} aria-describedby={errors.password ? "password-error" : undefined} /></Field>
        {password && passwordChecks(password).some(c => !c.ok) && <PasswordChecklist password={password} />}
      </div>
      <Field id="confirm" label="Confirm new password" error={errors.confirm}><PasswordInput id="confirm" autoComplete="new-password" value={confirm} onChange={e => { setConfirm(e.target.value); setErrors(s => ({ ...s, confirm: undefined })); }} aria-invalid={!!errors.confirm} aria-describedby={errors.confirm ? "confirm-error" : undefined} /></Field>
      <Button type="submit" size="lg" block loading={loading}>Change password</Button>
    </form>
  );
}
