"use client";
import { ThemeSwitch } from "@/components/theme-provider";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronDown, LogOut, Menu, Search } from "lucide-react";
import { useSession } from "@/components/auth/session-provider";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ADMIN_NAV } from "@/lib/nav";
import { activeAdminHref, adminBreadcrumbs, adminNavCounts, adminPendingTotal, badgeLabel, formatBadge, type AdminOverviewCounts } from "@/lib/nav-helpers";
import { Breadcrumbs } from "./breadcrumbs";
import { GlobalSearch } from "@/components/admin/global-search";
import { getOverview } from "@/lib/admin-api";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

function SidebarNav({ onNavigate, counts }: { onNavigate?: () => void; counts: Record<string, number> }) {
  const pathname = usePathname();
  // The most specific matching item is the active one (so "Fraud flags" does not also light up "Task review").
  const activeHref = activeAdminHref(ADMIN_NAV.flatMap(g => g.items.map(i => i.href)), pathname);
  return (
    <nav aria-label="Admin" className="min-w-0 space-y-5">
      {ADMIN_NAV.map(group => (
        <div key={group.group}>
          <p className="mb-1.5 px-3 text-meta font-semibold uppercase tracking-wider text-muted-foreground">{group.group}</p>
          <ul className="space-y-0.5">
            {group.items.map(item => {
              const active = item.href === activeHref;
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
                    className={cn("flex min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-body font-medium transition-colors lg:py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40", active ? "bg-brand-pale text-brand-ink" : "text-foreground/80 hover:bg-subtle")}>
                    <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-brand-link" : "text-muted-foreground")} aria-hidden />
                    <span className="min-w-0 flex-1">{item.label}</span>
                    {formatBadge(counts[item.href]) && (
                      <span className="ml-auto grid min-w-[22px] shrink-0 place-items-center rounded-full bg-error/10 px-1.5 text-[11px] font-bold leading-[20px] text-error">
                        <span aria-hidden>{formatBadge(counts[item.href])}</span>
                        <span className="sr-only">, {badgeLabel(counts[item.href], "waiting")}</span>
                      </span>
                    )}
                    {active && !formatBadge(counts[item.href]) && <span aria-hidden className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-brand-link" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Account menu in the header: who is signed in, a way back to the overview, and Sign out. Admin accounts have no profile screen, so none is linked. */
function AccountMenu() {
  const { user, signOut } = useSession();
  const { toast } = useToast();
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { setOpen(false); }, [pathname]);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); ref.current?.querySelector<HTMLButtonElement>("button[aria-haspopup]")?.focus(); } };
    document.addEventListener("mousedown", onDown); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const initials = user ? `${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase() : "AD";
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : "Administrator";
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1 rounded-full p-0.5 pr-1.5 hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-deep text-small font-bold text-white">{initials}</span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label="Account" className="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-border bg-card p-1.5 shadow-lg">
          <div className="px-3 py-2"><p className="truncate text-body font-semibold">{name}</p>{user?.email && <p className="truncate text-small text-muted-foreground">{user.email}</p>}</div>
          <div className="my-1 h-px bg-border" />
          <Link role="menuitem" href="/admin" className="flex items-center gap-2 rounded-xl px-3 py-2 text-body hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">Overview</Link>
          <button role="menuitem" type="button" onClick={async () => { try { await signOut(); } catch { toast({ kind: "error", title: "Could not sign out", message: "Check your connection and try again. Your session is still active." }); } }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-body text-error hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
        </div>
      )}
    </div>
  );
}

/**
 * Desktop: fixed left sidebar + top header. Phone: header with a menu button that opens the same navigation in a drawer.
 * Header search looks across users, campaigns, tasks, transactions and tickets; the bell shows how many reviews are waiting (submissions, campaigns, withdrawals, refunds) and opens the overview.
 * Access is guarded by <RequireRole role="ADMIN"> in the layout (hides the screens); the API enforces admin-only on every request.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [searching, setSearching] = React.useState(false);
  const pathname = usePathname();
  const [overview, setOverview] = React.useState<AdminOverviewCounts | null>(null);
  // One request to the existing /overview endpoint feeds both the sidebar counts and the bell; it pauses while the tab is hidden.
  React.useEffect(() => {
    const load = () => { if (document.visibilityState === "visible") getOverview().then(o => setOverview(o as AdminOverviewCounts)).catch(() => undefined); };
    load();
    const t = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", load); };
  }, []);
  const counts = adminNavCounts(overview);
  const pending = adminPendingTotal(overview);
  const crumbs = adminBreadcrumbs(pathname);
  return (
    <div className="min-h-dvh min-w-0 max-w-full overflow-x-clip bg-subtle">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-body focus:font-semibold focus:shadow-lg">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-[260px] flex-col border-r border-border bg-card lg:flex">
        <div className="flex h-16 shrink-0 items-center px-5"><Logo href="/admin" /></div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 pt-2 [touch-action:pan-y]"><SidebarNav counts={counts} /></div>
      </aside>

      <div className="min-w-0 max-w-full lg:pl-[260px]">
        <header className="sticky top-0 z-30 flex h-[calc(4rem+env(safe-area-inset-top,0px))] min-w-0 items-center gap-1.5 border-b border-border bg-card/90 px-3 pt-safe backdrop-blur sm:gap-3 sm:px-4 lg:px-8">
          <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></Button>
          <div className="shrink-0 lg:hidden"><Logo href="/admin" compact /></div>
          <GlobalSearch className="ml-auto hidden max-w-md flex-1 md:block lg:ml-0" />
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2 md:ml-0">
            <Button variant="ghost" size="icon" className="md:hidden" aria-label="Search" onClick={() => setSearching(true)}><Search className="h-5 w-5" /></Button>
            <Link href="/admin" aria-label={pending ? `${pending > 99 ? "More than 99" : pending} items waiting for review` : "Nothing waiting for review"} className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">
              <Bell className="h-5 w-5" aria-hidden />
              {formatBadge(pending) && <span aria-hidden className="absolute right-0.5 top-0.5 grid min-w-[18px] place-items-center rounded-full bg-error px-1 text-[10px] font-bold leading-[18px] text-white">{formatBadge(pending)}</span>}
            </Link>
            <ThemeSwitch />
            <AccountMenu />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1400px] overflow-x-clip px-3 py-5 focus:outline-none sm:px-4 sm:py-6 lg:px-8"><Breadcrumbs items={crumbs} />{children}</main>
      </div>

      <Dialog open={searching} onOpenChange={setSearching}>
        {/* Tall enough that the result list has room inside the dialog on a phone. */}
        <DialogContent title="Search" className="top-4 h-[85dvh] translate-y-0"><GlobalSearch autoFocus onNavigate={() => setSearching(false)} /></DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent variant="drawer-left" title="Menu">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-safe [touch-action:pan-y]">
            <SidebarNav counts={counts} onNavigate={() => setOpen(false)} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
