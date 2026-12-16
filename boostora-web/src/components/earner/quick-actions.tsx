import Link from "next/link";
import { ArrowDownToLine, ListChecks, Users, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WithdrawAvailability } from "@/lib/earner-dashboard";

type Action = { label: string; href: string; icon: LucideIcon; disabledReason?: string };

/** Shortcuts to existing Earner screens. Withdraw is shown as unavailable (with the reason) instead of leading to a dead end. */
export function QuickActions({ withdraw }: { withdraw: WithdrawAvailability }) {
  const actions: Action[] = [
    { label: "Browse tasks", href: "/earner/tasks", icon: ListChecks },
    { label: "Earnings", href: "/earner/wallet", icon: Wallet },
    { label: "Withdraw", href: "/earner/wallet/withdrawals", icon: ArrowDownToLine, disabledReason: withdraw.available ? undefined : withdraw.reason },
    { label: "Invite friends", href: "/earner/referral", icon: Users },
  ];
  const tile = "flex flex-col items-center gap-1.5 rounded-card border border-border bg-card px-1 py-3 text-center";
  const icon = (A: LucideIcon, off: boolean) => <span className={cn("grid h-10 w-10 place-items-center rounded-full", off ? "bg-subtle text-muted-foreground" : "bg-brand-pale text-brand-link")}><A className="h-5 w-5" aria-hidden /></span>;
  return (
    <nav aria-label="Quick actions">
      <ul className="grid grid-cols-4 gap-2">
        {actions.map(a => (
          <li key={a.label}>
            {a.disabledReason ? (
              <div aria-disabled="true" className={cn(tile, "opacity-70")}>{icon(a.icon, true)}<span className="text-meta font-semibold">{a.label}</span><span className="text-[10px] leading-3 text-muted-foreground">{a.disabledReason}</span></div>
            ) : (
              <Link href={a.href} className={cn(tile, "hover:bg-subtle")}>{icon(a.icon, false)}<span className="text-meta font-semibold">{a.label}</span></Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
