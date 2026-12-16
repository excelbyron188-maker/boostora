"use client";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Clock, XCircle, type LucideIcon } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { ListSkeleton } from "@/components/earner/loadable";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import type { ActivityItem } from "@/lib/earner-dashboard";
import { timeAgo } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { cn } from "@/lib/utils";

function iconFor(i: ActivityItem): { Icon: LucideIcon; cls: string } {
  if (i.kind === "approved") return { Icon: CheckCircle2, cls: "bg-success/10 text-success" };
  if (i.kind === "rejected") return { Icon: XCircle, cls: "bg-error/10 text-error" };
  if (i.kind === "submitted") return { Icon: Clock, cls: "bg-warning/15 text-warning-foreground" };
  return i.credit ? { Icon: ArrowDownLeft, cls: "bg-success/10 text-success" } : { Icon: ArrowUpRight, cls: "bg-subtle text-muted-foreground" };
}

/** Compact activity feed. `items` is null while loading or when it could not be loaded. */
export function RecentActivity({ items, loading, error, onRetry, now }: { items: ActivityItem[] | null; loading: boolean; error?: string; onRetry: () => void; now: number }) {
  if (items === null && loading) return <ListSkeleton rows={3} height="h-16" />;
  if (items === null) return <ErrorState title="Could not load your activity" message={error} onRetry={onRetry} className="py-6" />;
  if (items.length === 0) return <EmptyState icon={Clock} title="No activity yet" message="Approved tasks, rewards and withdrawals will show up here once you get started." action={<Button asChild size="sm"><Link href="/earner/tasks">Browse tasks</Link></Button>} />;
  return (
    <ul className="divide-y divide-border rounded-card border border-border bg-card">
      {items.map(i => {
        const { Icon, cls } = iconFor(i);
        return (
          <li key={i.id}>
            <Link href={i.href} className="flex items-center gap-3 p-3.5 hover:bg-subtle">
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", cls)}><Icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold">{i.title}</span>
                {i.detail && <span className="block truncate text-meta text-muted-foreground">{i.detail}</span>}
                <span className="block text-meta text-muted-foreground">{timeAgo(i.at, now)}</span>
              </span>
              <span className="flex flex-col items-end gap-1">
                {i.amountKobo !== undefined && <span className={cn("text-title font-bold tabular-nums", i.credit ? "text-success" : "text-foreground")}>{i.credit ? "+" : "−"}{formatNaira(i.amountKobo, { hideKobo: true })}</span>}
                {i.status && <StatusBadge status={i.status} />}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
