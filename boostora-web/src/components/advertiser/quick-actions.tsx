import Link from "next/link";
import { LifeBuoy, Megaphone, PlusCircle, Receipt, ScrollText, Wallet, type LucideIcon } from "lucide-react";

const ACTIONS: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Create campaign", href: "/advertiser/create", icon: PlusCircle },
  { label: "Campaigns", href: "/advertiser/campaigns", icon: Megaphone },
  { label: "Orders", href: "/advertiser/orders", icon: ScrollText },
  { label: "Wallet", href: "/advertiser/wallet", icon: Wallet },
  { label: "Deposits", href: "/advertiser/wallet/deposits", icon: Receipt },
  { label: "Support", href: "/advertiser/support", icon: LifeBuoy },
];

/** Shortcuts to existing Advertiser screens. */
export function QuickActions() {
  return (
    <nav aria-label="Quick actions">
      <ul className="grid grid-cols-3 gap-2">
        {ACTIONS.map(a => (
          <li key={a.label}>
            <Link href={a.href} className="flex flex-col items-center gap-1.5 rounded-card border border-border bg-card px-1 py-3 text-center hover:bg-subtle">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-pale text-brand-link"><a.icon className="h-5 w-5" aria-hidden /></span>
              <span className="text-meta font-semibold">{a.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
