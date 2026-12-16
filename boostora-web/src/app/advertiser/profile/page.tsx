"use client";
import { InstallApp } from "@/components/install-app";
import { ThemeToggle } from "@/components/theme-provider";
import * as React from "react";
import Link from "next/link";
import { Bell, ChevronRight, LifeBuoy, LogOut, RotateCcw, ScrollText, ShieldCheck, Receipt, KeyRound, Landmark, ArrowDownToLine, type LucideIcon } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { useSession } from "@/components/auth/session-provider";
import { CopyButton } from "@/components/earner/copy-button";
import { NotificationBell } from "@/components/earner/bell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";

const LINKS: { href: string; label: string; hint: string; icon: LucideIcon }[] = [
  { href: "/advertiser/orders", label: "Order history", hint: "Everything that happened on your campaigns", icon: ScrollText },
  { href: "/advertiser/wallet/bank-accounts", label: "Bank accounts", hint: "Verified destination for wallet withdrawals", icon: Landmark },
  { href: "/advertiser/wallet/withdrawals", label: "Withdrawals", hint: "Withdraw available advertiser wallet funds", icon: ArrowDownToLine },
  { href: "/advertiser/wallet/deposits", label: "Deposit history", hint: "Funds added to your wallet", icon: Receipt },
  { href: "/advertiser/refunds", label: "Refund history", hint: "View historical refund requests", icon: RotateCcw },
  { href: "/advertiser/notifications", label: "Notifications", hint: "Campaign, wallet and account updates", icon: Bell },
  { href: "/advertiser/api-access", label: "API access", hint: "Keys for placing orders from your own software", icon: KeyRound },
  { href: "/advertiser/security", label: "Security", hint: "Password and recent sign-ins", icon: ShieldCheck },
  { href: "/advertiser/support", label: "Support", hint: "FAQs, tickets and contact details", icon: LifeBuoy },
];

export default function AdvertiserProfilePage() {
  const { user, signOut } = useSession();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  if (!user) return null;
  const initials = `${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase();
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between"><h1 className="text-page font-bold">Profile</h1><NotificationBell /></div>
      <Card><CardContent className="space-y-3">
        <div className="flex items-center gap-3.5">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-brand-deep text-[22px] font-bold text-brand-lime" aria-hidden>{initials}</span>
          <div className="min-w-0 flex-1"><p className="truncate text-section font-bold">{user.firstName} {user.lastName}</p><p className="truncate text-small text-muted-foreground">@{user.username}</p><p className="truncate text-small text-muted-foreground">{user.email}</p></div>
          <StatusBadge status={user.status} />
        </div>
        {user.referralCode && (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-brand-pale px-3.5 py-2.5">
            <div><p className="text-meta text-muted-foreground">Referral code</p><p className="text-title font-bold tracking-wider text-brand-ink">{user.referralCode}</p></div>
            <CopyButton text={user.referralCode} />
          </div>
        )}
        {user.emailVerifiedAt && <p className="text-meta text-muted-foreground">Email verified {formatDate(user.emailVerifiedAt)}</p>}
      </CardContent></Card>
      <section aria-labelledby="appearance-heading">
        <h2 id="appearance-heading" className="mb-2 text-title font-semibold">Appearance</h2>
        <ThemeToggle />
        <p className="mt-1.5 text-meta text-muted-foreground">Saved on this device only. System follows your phone or computer setting.</p>
      </section>
      <InstallApp />
      <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
        {LINKS.map(l => (
          <li key={l.href}><Link href={l.href} className="flex items-center gap-3 p-3.5 hover:bg-subtle">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-pale text-brand-link"><l.icon className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0 flex-1"><span className="block text-body font-semibold">{l.label}</span><span className="block truncate text-small text-muted-foreground">{l.hint}</span></span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
          </Link></li>
        ))}
      </ul>
      <Button variant="outline" block loading={busy} onClick={async () => { setBusy(true); try { await signOut(); } catch { toast({ kind: "error", title: "Could not sign out", message: "Check your connection and try again. Your session is still active." }); } finally { setBusy(false); } }}><LogOut className="h-4 w-4" aria-hidden />Sign out</Button>
    </div>
  );
}
