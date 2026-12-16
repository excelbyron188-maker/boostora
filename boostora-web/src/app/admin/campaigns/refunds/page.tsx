"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/app/status-badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Chips, Pager, ReasonDialog, TableWrap, useRun } from "@/components/admin/kit";
import { decideRefund, getRefundQueue, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime, humanize } from "@/lib/format";
import { formatNaira } from "@/lib/money";

export default function Refunds() {
  const [status, setStatus] = React.useState("PENDING"); const [page, setPage] = React.useState(1);
  const state = useApi(s => getRefundQueue(status, page, s), [status, page]);
  const { run } = useRun();
  const [reject, setReject] = React.useState<R | null>(null);
  return (
    <div className="space-y-4">
      <Link href="/admin/campaigns" className="inline-flex items-center gap-1.5 text-small font-medium text-brand-link"><ArrowLeft className="h-4 w-4" />Campaigns</Link>
      <PageHeader title="Historical refund requests" description="Current policy returns only unspent campaign funds automatically to the advertiser wallet. Completed engagement spend is not refundable; historical requests can be declined and closed." />
      <Chips value={status} onChange={s => { setStatus(s); setPage(1); }} options={["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map(s => ({ value: s, label: humanize(s) }))} />
      {state.data === null && state.loading ? <Skeleton className="h-48 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title={`No ${status.toLowerCase()} requests`} />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>Campaign</TH><TH>Advertiser</TH><TH className="text-right">Amount</TH><TH>Reason</TH><TH>Status</TH><TH>Requested</TH><TH /></tr></THead>
            <TBody>{state.data.items.map(r => (
              <TR key={r.id}>
                <TD><Link href={`/admin/campaigns/${r.campaignId}`} className="font-semibold text-brand-ink hover:underline">{r.campaign?.title}</Link></TD><TD>@{r.advertiser?.username}</TD>
                <TD className="text-right font-semibold tabular-nums">{formatNaira(r.amountKobo)}</TD>
                <TD className="max-w-[280px] text-small">{r.reason}{r.reviewReason && <div className="mt-1 text-meta text-muted-foreground">Decision: {r.reviewReason}</div>}</TD>
                <TD><StatusBadge status={r.status} /></TD><TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(r.createdAt)}</TD>
                <TD>{r.status === "PENDING" && <Button size="sm" variant="outline" onClick={() => setReject(r)}>Close request</Button>}</TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
      <ReasonDialog open={!!reject} onOpenChange={o => !o && setReject(null)} title="Close this historical refund request?" label="Reason the advertiser will see" danger confirmLabel="Close request" onSubmit={n => run(reject!.id, () => decideRefund(reject!.id, "REJECT", n), "Refund declined", state.reload)} />
    </div>
  );
}
