import { Suspense } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata = { title: "Sign in" };

export default function Page() {
  return (
    <AuthShell title="Sign in" description="Welcome back to Boostora.">
      <Suspense><LoginForm /></Suspense>
    </AuthShell>
  );
}
