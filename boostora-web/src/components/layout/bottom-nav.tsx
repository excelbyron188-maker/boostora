"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ADVERTISER_NAV, EARNER_NAV } from "@/lib/nav";
import { badgeLabel, formatBadge, isBottomNavActive } from "@/lib/nav-helpers";
import { useUnreadCount } from "./unread-provider";

export function BottomNav({ variant }: { variant: "earner" | "advertiser" }) {
  const pathname = usePathname();
  const { count: unread } = useUnreadCount();
  const items = variant === "earner" ? EARNER_NAV : ADVERTISER_NAV;
  const root = items[0].href;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[430px] border-t border-border bg-card/95 pb-safe backdrop-blur">
      <ul className={cn("grid px-1 pt-1.5", variant === "advertiser" ? "grid-cols-6" : "grid-cols-5")}>
        {items.map(item => {
          const active = isBottomNavActive(item, root, pathname);
          const Icon = item.icon;
          const badge = item.badge === "unread" ? formatBadge(unread) : null;
          const spoken = item.badge === "unread" ? badgeLabel(unread, "unread notifications") : "";
          return (
            <li key={item.href} className="min-w-0">
              <Link href={item.href} aria-current={active ? "page" : undefined}
                className={cn("flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 font-semibold transition-colors active:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/50", variant === "advertiser" ? "text-[10px] leading-3" : "text-meta")}>
                {item.emphasis ? (
                  <span className="-mt-4 grid h-10 w-10 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_0_18px_rgba(179,243,75,0.65)] ring-4 ring-card"><Icon className="h-5 w-5" aria-hidden /></span>
                ) : (
                  <span className={cn("relative grid h-8 w-9 place-items-center rounded-full transition-colors", active ? "bg-brand-lime-soft text-brand-ink" : "text-muted-foreground")}>
                    <Icon className="h-[21px] w-[21px]" aria-hidden />
                    {badge && <span aria-hidden className="absolute right-0 top-[-2px] grid min-w-[16px] place-items-center rounded-full bg-error px-1 text-[10px] font-bold leading-4 text-white ring-2 ring-card">{badge}</span>}
                  </span>
                )}
                <span className={cn("whitespace-nowrap", active ? "text-brand-ink" : "text-muted-foreground", item.emphasis && "-mt-0.5")}>{item.label}</span>
                {spoken && <span className="sr-only">, {spoken}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
