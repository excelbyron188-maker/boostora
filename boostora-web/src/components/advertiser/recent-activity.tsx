"use client";
import Link from "next/link";
import { Clock } from "lucide-react";
import { ListSkeleton } from "@/components/earner/loadable";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import type { AdvertiserActivity } from "@/lib/advertiser-dashboard";
import { timeAgo } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { cn } from "@/lib/utils";

/** Compact activity feed. `items` is null while loading or when it could not be loaded. */
export function RecentActivity({ items, loading, error, onRetry, now }: { items: AdvertiserActivity[] | null; loading: boolean; error?: string; onRetry: () => void; now: number }) {
  if (items === null && loading) return <ListSkeleton rows={3} height="h-16" />;
  if (items === null) return <ErrorState title="Could not load your activity" message={error} onRetry={onRetry} className="py-6" />;
  if (items.length === 0) return <EmptyState icon={Clock} title="No activity yet" message="Campaign updates, refunds and deposits will show up here." action={<Button asChild size="sm"><Link href="/advertiser/create">Create campaign</Link></Button>} />;
  return (
    <ul className="divide-y divide-border rounded-card border border-border bg-card">
      {items.map(i => (
        <li key={i.id}>
          <Link href={i.href} className="flex items-center justify-between gap-3 p-3.5 hover:bg-subtle">
            <span className="min-w-0">
              <span className="block truncate text-body font-semibold">{i.title}</span>
              {i.detail && <span className="block truncate text-meta text-muted-foreground">{i.detail}</span>}
              <span className="block text-meta text-muted-foreground">{timeAgo(i.at, now)}</span>
            </span>
            {i.amountKobo ? <span className={cn("text-small font-bold tabular-nums", i.credit ? "text-success" : "text-foreground")}>{i.credit ? "+" : ""}{formatNaira(i.amountKobo, { hideKobo: true })}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
