import { RequireRole } from "@/components/auth/route-guards";
import { MobileShell } from "@/components/layout/mobile-shell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RequireRole role="ADVERTISER"><MobileShell variant="advertiser">{children}</MobileShell></RequireRole>;
}
