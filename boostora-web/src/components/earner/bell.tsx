"use client";
import { useBase } from "@/lib/area";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useUnreadCount } from "@/components/layout/unread-provider";
import { formatBadge } from "@/lib/nav-helpers";

export function NotificationBell() {
  const base = useBase();
  const { count: n } = useUnreadCount();
  const badge = formatBadge(n);
  return (
    <Link href={`${base}/notifications`} aria-label={badge ? `Notifications, ${n > 99 ? "more than 99" : n} unread` : "Notifications"} className="relative grid h-11 w-11 place-items-center rounded-full border border-border bg-card hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">
      <Bell className="h-5 w-5" aria-hidden />
      {badge && <span aria-hidden className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-error px-1 text-[10px] font-bold leading-[18px] text-white">{badge}</span>}
    </Link>
  );
}
