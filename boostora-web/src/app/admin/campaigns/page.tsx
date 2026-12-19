"use client";
import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { StatCard } from "@/components/app/stat-card";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Chips, FilterSelect, Pager, SearchBox, TableWrap, useFilters } from "@/components/admin/kit";
import { getAdminCampaigns, getBudgetSummary, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDate, humanize, platformLabel, PLATFORM_KEYS } from "@/lib/format";
import { formatNaira } from "@/lib/money";

const TABS = [{ value: "PENDING_APPROVAL", label: "Needs approval" }, { value: "ACTIVE", label: "Active" }, { value: "PAUSED", label: "Paused" }, { value: "COMPLETED", label: "Completed" }, { value: "REJECTED", label: "Rejected" }, { value: "STOPPED,CANCELLED", label: "Stopped" }, { value: "", label: "All" }];

function Campaigns() {
  const sp = useSearchParams();
  const { f, set, page, setPage } = useFilters({ status: sp.get("status") ?? (sp.get("q") ? "" : "PENDING_APPROVAL"), q: sp.get("q") ?? "", sort: "", order: "", platform: "", advertiserId: sp.get("advertiserId") ?? "" });
  const state = useApi(s => getAdminCampaigns({ ...f, page }, s), [f.status, f.q, f.platform, f.advertiserId, f.sort, f.order, page]);
  const budget = useApi<R>(s => getBudgetSummary(s));
  return (
    <div className="space-y-4">
      <PageHeader title="Campaigns" description="Review advertiser campaigns, watch budgets, and step in when something is wrong." actions={<Button variant="outline" size="sm" asChild><Link href="/admin/campaigns/refunds">Refund requests</Link></Button>} />
      {budget.data && <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Held for live campaigns" value={formatNaira(budget.data.heldForLiveCampaignsKobo)} /><StatCard label="Advertiser spend" value={formatNaira(budget.data.advertiserFundsInCampaigns.spentKobo)} />
        <StatCard label="Gross margin" value={formatNaira(budget.data.grossMarginKobo)} hint="Spend minus earner rewards" /><StatCard label="Refund requests" value={String(budget.data.pendingRefundRequests.count)} hint={formatNaira(budget.data.pendingRefundRequests.amountKobo)} /></div>}
      <Chips value={f.status} onChange={status => set({ status })} options={TABS.map(t => ({ ...t, count: t.value === "PENDING_APPROVAL" ? budget.data?.campaignCounts?.PENDING_APPROVAL : undefined }))} />
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-[220px] flex-1" value={f.q} onChange={q => set({ q })} placeholder="Title, link, advertiser or campaign ID" />
        <FilterSelect label="Platform" value={f.platform} onChange={platform => set({ platform })} options={[{ value: "", label: "All platforms" }, ...PLATFORM_KEYS.map(p => ({ value: p, label: platformLabel(p) }))]} />
        <FilterSelect label="Sort" value={f.sort ? `${f.sort}:${f.order}` : ""} onChange={v => { const [sort = "", order = ""] = v.split(":"); set({ sort, order }); }}
          options={[{ value: "", label: "Default order" }, { value: "createdAt:desc", label: "Newest" }, { value: "createdAt:asc", label: "Oldest" }, { value: "budgetKobo:desc", label: "Largest budget" }, { value: "spentKobo:desc", label: "Most spent" }]} />
        {f.advertiserId && <Button variant="soft" size="sm" onClick={() => set({ advertiserId: "" })}>One advertiser only ✕</Button>}
      </div>
      {state.data === null && state.loading ? <Skeleton className="h-64 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title="No campaigns here" />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>Campaign</TH><TH>Advertiser</TH><TH>Progress</TH><TH className="text-right">Budget</TH><TH>Status</TH><TH>Submitted</TH></tr></THead>
            <TBody>{state.data.items.map(c => (
              <TR key={c.id}>
                <TD><Link href={`/admin/campaigns/${c.id}`} className="font-semibold text-brand-ink hover:underline">{c.title}</Link><div className="text-meta text-muted-foreground">{platformLabel(c.platform)} · {humanize(c.engagementType)}</div></TD>
                <TD>@{c.advertiser?.username}</TD>
                <TD className="min-w-[130px]"><div className="h-1.5 overflow-hidden rounded-full bg-brand-pale"><div className="h-full bg-brand-link" style={{ width: `${c.progressPercent}%` }} /></div><div className="mt-1 text-meta text-muted-foreground">{c.completedCount} / {c.quantity} ({c.progressPercent}%)</div></TD>
                <TD className="text-right tabular-nums">{formatNaira(c.budgetKobo)}<div className="text-meta text-muted-foreground">{formatNaira(c.spentKobo)} spent</div></TD>
                <TD><StatusBadge status={c.status} /></TD><TD className="whitespace-nowrap text-muted-foreground">{formatDate(c.submittedAt ?? c.createdAt)}</TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
    </div>
  );
}
function FromUrl() { return <Campaigns key={useSearchParams().toString()} />; }
export default function Page() { return <Suspense fallback={<Skeleton className="h-64 w-full rounded-card" />}><FromUrl /></Suspense>; }
