"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import { verifyEmail } from "@/lib/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/states";
import { ResendVerification } from "./resend-verification";

/** Opens from the link in the verification email: /verify-email?token=… */
export function VerifyEmailPanel() {
  const token = useSearchParams().get("token");
  const [state, setState] = React.useState<"verifying" | "ok" | "bad" | "error" | "missing">(token ? "verifying" : "missing");
  const ran = React.useRef(false); // the link is single-use, so never send it twice (React strict mode runs effects twice in development)
  React.useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    verifyEmail(token).then(() => setState("ok")).catch(e => setState(e instanceof ApiError && e.code === "INVALID_OR_EXPIRED_TOKEN" ? "bad" : "error"));
  }, [token]);

  if (state === "verifying") return <div className="flex items-center gap-3 py-4"><Spinner /><p className="text-body">Verifying your email…</p></div>;
  if (state === "ok") return (
    <div className="space-y-4"><Alert tone="success" title="Email verified">Your account is ready. You can sign in now.</Alert><Button asChild size="lg" block><Link href="/login?reason=verified">Sign in</Link></Button></div>
  );
  if (state === "error") return (
    <div className="space-y-4">
      <Alert tone="error" title="Could not verify">Something went wrong reaching Boostora. Please try the link again in a moment.</Alert>
      <Button asChild variant="outline" block><Link href="/login">Back to sign in</Link></Button>
    </div>
  );
  return (
    <div className="space-y-4">
      <Alert tone={state === "missing" ? "info" : "error"} title={state === "missing" ? "Open the link from your email" : "This link cannot be used"}>
        {state === "missing" ? "Use the verification link we emailed you, or ask for a new one below." : "It is invalid, already used or expired. Ask for a new one below."}
      </Alert>
      <ResendVerification />
    </div>
  );
}
