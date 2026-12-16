"use client";
import * as React from "react";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/app/status-badge";
import { ListSkeleton } from "@/components/earner/loadable";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { cancelRefundRequest, getRefundRequests, type RefundRequest } from "@/lib/advertiser-api";
import { formatDate } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { errorMessage } from "@/lib/use-api";
import { usePaged } from "@/lib/use-paged";

export default function RefundsPage() {
  const { toast } = useToast();
  const list = usePaged<RefundRequest>((p, s) => getRefundRequests(p, s), []);
  const [target, setTarget] = React.useState<RefundRequest | null>(null);
  const [busy, setBusy] = React.useState(false);
  async function cancel() {
    if (!target) return;
    setBusy(true);
    try { await cancelRefundRequest(target.id); toast({ kind: "success", title: "Refund request withdrawn" }); setTarget(null); list.reload(); }
    catch (e) { toast({ kind: "error", title: "Could not withdraw the request", message: errorMessage(e) }); setTarget(null); list.reload(); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <ScreenHeader title="Refund requests" backHref="/advertiser/profile" />
      {list.loading ? <ListSkeleton rows={3} height="h-24" />
        : list.error && list.items.length === 0 ? <ErrorState message={list.error} onRetry={list.reload} />
        : list.items.length === 0 ? <EmptyState icon={RotateCcw} title="No refund requests" message="Unspent campaign funds are returned automatically to your wallet when you pause, stop or cancel a campaign. This page only shows any historical refund requests." />
        : (
          <>
            <ul className="space-y-2.5">
              {list.items.map(r => (
                <li key={r.id}>
                  <Card className="space-y-2 p-3.5">
                    <div className="flex items-start justify-between gap-2"><Link href={`/advertiser/campaigns/${r.campaign.id}`} className="min-w-0 truncate text-title font-semibold">{r.campaign.title}</Link><StatusBadge status={r.status} /></div>
                    <p className="text-body font-bold tabular-nums">{formatNaira(r.amountKobo)} <span className="text-meta font-normal text-muted-foreground">· {formatDate(r.createdAt)}</span></p>
                    <p className="whitespace-pre-wrap text-small text-muted-foreground">{r.reason}</p>
                    {r.reviewReason && <p className="rounded-xl bg-subtle p-2.5 text-small">Our reply: {r.reviewReason}</p>}
                    {r.status === "PENDING" && <Button size="sm" variant="outline" onClick={() => setTarget(r)}>Withdraw request</Button>}
                  </Card>
                </li>
              ))}
            </ul>
            {list.hasMore && <Button variant="outline" block loading={list.moreLoading} onClick={list.more}>Show more</Button>}
          </>
        )}
      <ConfirmDialog open={target !== null} onOpenChange={o => !o && !busy && setTarget(null)} loading={busy} onConfirm={cancel} title="Withdraw this request?" description="This withdraws the historical request. Unspent campaign funds are returned automatically to your wallet when a campaign is paused, stopped or cancelled." confirmLabel="Withdraw" />
    </div>
  );
}
