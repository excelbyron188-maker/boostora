import { RequireRole } from "@/components/auth/route-guards";
import { AccountBanner } from "@/components/earner/account-banner";
import { MobileShell } from "@/components/layout/mobile-shell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RequireRole role="EARNER"><MobileShell variant="earner"><AccountBanner />{children}</MobileShell></RequireRole>;
}
