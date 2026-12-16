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
      <ul className="grid grid-cols-5 px-1 pt-1.5">
        {items.map(item => {
          const active = isBottomNavActive(item, root, pathname);
          const Icon = item.icon;
          const badge = item.badge === "unread" ? formatBadge(unread) : null;
          const spoken = item.badge === "unread" ? badgeLabel(unread, "unread notifications") : "";
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined}
                className="flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-meta font-semibold transition-colors active:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/50">
                {item.emphasis ? (
                  <span className="-mt-5 grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-lime ring-4 ring-card"><Icon className="h-6 w-6" aria-hidden /></span>
                ) : (
                  <span className={cn("relative grid h-8 w-12 place-items-center rounded-full transition-colors", active ? "bg-brand-lime-soft text-brand-ink" : "text-muted-foreground")}>
                    <Icon className="h-[22px] w-[22px]" aria-hidden />
                    {badge && <span aria-hidden className="absolute right-1 top-[-2px] grid min-w-[16px] place-items-center rounded-full bg-error px-1 text-[10px] font-bold leading-4 text-white ring-2 ring-card">{badge}</span>}
                  </span>
                )}
                <span className={cn(active ? "text-brand-ink" : "text-muted-foreground", item.emphasis && "-mt-0.5")}>{item.label}</span>
                {spoken && <span className="sr-only">, {spoken}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
