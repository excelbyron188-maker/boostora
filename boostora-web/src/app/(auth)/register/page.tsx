import { Suspense } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata = { title: "Create your account" };

export default function Page() {
  return (
    <AuthShell title="Create your account" description="Join as an earner or an advertiser.">
      <Suspense><RegisterForm /></Suspense>
    </AuthShell>
  );
}
