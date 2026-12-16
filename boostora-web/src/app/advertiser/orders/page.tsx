"use client";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { ListSkeleton } from "@/components/earner/loadable";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { getOrderHistory, type OrderEvent } from "@/lib/advertiser-api";
import { eventLabel } from "@/lib/advertiser-rules";
import { formatDateTime, humanize, platformLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { usePaged } from "@/lib/use-paged";

export default function OrderHistoryPage() {
  const list = usePaged<OrderEvent>((p, s) => getOrderHistory(p, s), []);
  return (
    <div className="space-y-4">
      <ScreenHeader title="Order history" backHref="/advertiser/profile" description="Everything that happened across your campaigns, newest first." />
      {list.loading ? <ListSkeleton rows={6} height="h-16" />
        : list.error && list.items.length === 0 ? <ErrorState message={list.error} onRetry={list.reload} />
        : list.items.length === 0 ? <EmptyState icon={ScrollText} title="No orders yet" message="Orders and changes to your campaigns will be listed here." />
        : (
          <>
            <ul className="divide-y divide-border rounded-card border border-border bg-card">
              {list.items.map(ev => (
                <li key={ev.id}>
                  <Link href={`/advertiser/campaigns/${ev.campaign.id}`} className="flex items-start justify-between gap-3 p-3.5 hover:bg-subtle">
                    <div className="min-w-0">
                      <p className="text-body font-semibold">{eventLabel(ev.type)}{ev.quantityDelta ? ` · ${ev.quantityDelta > 0 ? "+" : ""}${ev.quantityDelta.toLocaleString("en-NG")}` : ""}</p>
                      <p className="truncate text-small text-muted-foreground">{ev.campaign.title} · {platformLabel(ev.campaign.platform)} {humanize(ev.campaign.engagementType)}</p>
                      <p className="text-meta text-muted-foreground">{formatDateTime(ev.createdAt)}</p>
                    </div>
                    {ev.amountKobo ? <span className="text-small font-semibold tabular-nums">{formatNaira(ev.amountKobo, { hideKobo: true })}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
            {list.hasMore && <Button variant="outline" block loading={list.moreLoading} onClick={list.more}>Show more</Button>}
          </>
        )}
    </div>
  );
}
