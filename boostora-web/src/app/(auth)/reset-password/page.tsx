import { Suspense } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <AuthShell title="Choose a new password" description="Pick a password you have not used here before.">
      <Suspense><ResetPasswordForm /></Suspense>
    </AuthShell>
  );
}
