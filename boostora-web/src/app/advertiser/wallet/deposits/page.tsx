"use client";
import { useApi } from "@/lib/use-api";
import { getAdvertiserDeposits } from "@/lib/earner-api";
import { ScreenHeader } from "@/components/earner/screen-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNaira } from "@/lib/money";
import { formatDateTime } from "@/lib/format";

export default function DepositHistoryPage() {
  const state = useApi(s => getAdvertiserDeposits(s), []);
  return <div className="space-y-4">
    <ScreenHeader title="Deposit history" backHref="/advertiser/wallet" description="Track your Korapay checkout attempts and confirmed wallet deposits." />
    {state.data === null && state.loading ? <Skeleton className="h-48 w-full rounded-card" /> : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} /> : state.data.items.length === 0 ? <EmptyState title="No deposits yet" message="Your online deposit attempts will appear here." /> : state.data.items.map(d => <Card key={d.id} className="space-y-2 p-4"><div className="flex items-center justify-between gap-3"><span className="font-semibold tabular-nums">{formatNaira(d.expectedAmountKobo)}</span><StatusBadge status={d.status} /></div><p className="break-all text-xs text-muted-foreground">Reference: {d.reference}</p><p className="text-xs text-muted-foreground">Created {formatDateTime(d.createdAt)}{d.completedAt ? ` · Confirmed ${formatDateTime(d.completedAt)}` : ""}</p>{d.failureReason && <p className="text-sm text-danger">{d.failureReason}</p>}</Card>)}
  </div>;
}
