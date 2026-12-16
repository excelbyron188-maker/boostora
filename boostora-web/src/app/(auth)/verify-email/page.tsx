import { Suspense } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { VerifyEmailPanel } from "@/components/auth/verify-email-panel";

export const metadata = { title: "Verify your email" };

export default function Page() {
  return (
    <AuthShell title="Verify your email" description="Confirming your email address.">
      <Suspense><VerifyEmailPanel /></Suspense>
    </AuthShell>
  );
}
