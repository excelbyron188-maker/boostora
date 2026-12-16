"use client";
import * as React from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/app/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterSelect, Pager, SearchBox, TableWrap, useFilters } from "@/components/admin/kit";
import { ManualDepositDialog } from "@/components/admin/manual-deposit";
import { getAdvertisers } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDate, humanize } from "@/lib/format";
import { formatNaira } from "@/lib/money";

export default function Advertisers() {
  const { f, set, page, setPage } = useFilters({ q: "", status: "", sort: "createdAt", order: "desc" });
  const state = useApi(s => getAdvertisers({ ...f, page }, s), [f.q, f.status, f.sort, f.order, page]);
  const [target, setTarget] = React.useState<{ id: string; username: string } | null>(null);
  return (
    <div className="space-y-4">
      <PageHeader title="Advertisers" description="Spend, campaigns and manual wallet deposits." />
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-[220px] flex-1" value={f.q} onChange={q => set({ q })} placeholder="Name, email or username" />
        <FilterSelect label="Status" value={f.status} onChange={status => set({ status })} options={[{ value: "", label: "All statuses" }, ...["ACTIVE", "PENDING_VERIFICATION", "SUSPENDED", "BANNED", "DEACTIVATED"].map(s => ({ value: s, label: humanize(s) }))]} />
        <FilterSelect label="Sort" value={`${f.sort}:${f.order}`} onChange={v => { const [sort, order] = v.split(":"); set({ sort, order }); }}
          options={[{ value: "createdAt:desc", label: "Newest" }, { value: "createdAt:asc", label: "Oldest" }, { value: "username:asc", label: "Username A–Z" }]} />
      </div>
      {state.data === null && state.loading ? <Skeleton className="h-64 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title="No advertisers found" />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>Advertiser</TH><TH>Status</TH><TH className="text-right">Campaigns</TH><TH className="text-right">Funded</TH><TH className="text-right">Spent</TH><TH>Joined</TH><TH /></tr></THead>
            <TBody>{state.data.items.map(a => (
              <TR key={a.id}>
                <TD><Link href={`/admin/users/${a.id}`} className="font-semibold text-brand-ink hover:underline">{a.firstName} {a.lastName}</Link><div className="text-meta text-muted-foreground">@{a.username} · {a.email}</div></TD>
                <TD><StatusBadge status={a.status} /></TD>
                <TD className="text-right tabular-nums">{a.campaigns}{a.pendingCampaigns > 0 && <span className="ml-1 text-small text-warning">({a.pendingCampaigns} waiting)</span>}</TD>
                <TD className="text-right tabular-nums">{formatNaira(a.totalFundedKobo)}</TD><TD className="text-right tabular-nums">{formatNaira(a.totalSpentKobo)}</TD>
                <TD className="text-muted-foreground">{formatDate(a.createdAt)}</TD>
                <TD className="text-right"><div className="flex justify-end gap-1.5"><Button size="sm" variant="outline" asChild><Link href={`/admin/campaigns?advertiserId=${a.id}`}>Campaigns</Link></Button><Button size="sm" variant="soft" onClick={() => setTarget({ id: a.id, username: a.username })}>Record deposit</Button></div></TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
      <ManualDepositDialog target={target} onClose={() => setTarget(null)} onDone={state.reload} />
    </div>
  );
}
