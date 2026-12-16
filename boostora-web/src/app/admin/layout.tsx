import { RequireRole } from "@/components/auth/route-guards";
import { AdminShell } from "@/components/layout/admin-shell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RequireRole role="ADMIN"><AdminShell>{children}</AdminShell></RequireRole>;
}
