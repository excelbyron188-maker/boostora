import { Suspense } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata = { title: "Forgot password" };

export default function Page() {
  return (
    <AuthShell title="Forgot password" description="Enter your email and we will send you a reset link.">
      <Suspense><ForgotPasswordForm /></Suspense>
    </AuthShell>
  );
}
