"use client";
import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { StatCard } from "@/components/app/stat-card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { FilterSelect, Pager, SearchBox, TableWrap, useFilters } from "@/components/admin/kit";
import { ManualDepositDialog, PendingManualDeposits } from "@/components/admin/manual-deposit";
import { KorapayDepositMonitor } from "@/components/admin/korapay-deposit-monitor";
import { getAdminTransactions, getAdvertisers } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime, humanize, txLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";

const TYPES = ["TASK_REWARD", "REFERRAL_REWARD", "DEPOSIT", "CAMPAIGN_DEBIT", "WITHDRAWAL", "REFUND", "ADJUSTMENT"];

function PickAdvertiser({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (a: { id: string; username: string }) => void }) {
  const [q, setQ] = React.useState("");
  const list = useApi(s => getAdvertisers({ q, page: 1 }, s), [q, open]);
  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent title="Which advertiser?" description="Search by name, email or username.">
        <SearchBox value={q} onChange={setQ} placeholder="Search advertisers" />
        <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto">
          {(list.data?.items ?? []).map(a => <li key={a.id}><button type="button" className="w-full rounded-xl border border-border px-3 py-2 text-left hover:bg-subtle" onClick={() => onPick({ id: a.id, username: a.username })}><span className="font-semibold">{a.firstName} {a.lastName}</span> <span className="text-small text-muted-foreground">@{a.username} · {a.email}</span></button></li>)}
          {list.data && list.data.items.length === 0 && <li className="py-3 text-center text-small text-muted-foreground">No advertisers found.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function Transactions() {
  const sp = useSearchParams();
  const { f, set, page, setPage } = useFilters({ type: "", status: "", reference: sp.get("reference") ?? "", userId: "", from: "", to: "" });
  const state = useApi(s => getAdminTransactions({ ...f, page }, s), [f.type, f.status, f.reference, f.userId, f.from, f.to, page]);
  const [pick, setPick] = React.useState(false);
  const [target, setTarget] = React.useState<{ id: string; username: string } | null>(null);
  return (
    <div className="space-y-4">
      <PageHeader title="Transactions" description="The wallet ledger: every confirmed and pending money movement." actions={<Button onClick={() => setPick(true)}>Request manual deposit</Button>} />
      <PendingManualDeposits />
      <KorapayDepositMonitor />
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-[200px] flex-1" value={f.reference} onChange={reference => set({ reference })} placeholder="Reference" />
        <FilterSelect label="Type" value={f.type} onChange={type => set({ type })} options={[{ value: "", label: "All types" }, ...TYPES.map(t => ({ value: t, label: txLabel(t) }))]} />
        <FilterSelect label="Status" value={f.status} onChange={status => set({ status })} options={[{ value: "", label: "All statuses" }, ...["PENDING", "COMPLETED", "FAILED", "REVERSED"].map(t => ({ value: t, label: humanize(t) }))]} />
        <div className="flex items-center gap-1.5"><Input aria-label="From date" type="date" className="h-10 w-[150px]" value={f.from} onChange={e => set({ from: e.target.value })} /><span className="text-muted-foreground">to</span><Input aria-label="To date" type="date" className="h-10 w-[150px]" value={f.to} onChange={e => set({ to: e.target.value })} /></div>
        {f.userId && <Button variant="soft" size="sm" onClick={() => set({ userId: "" })}>Clear user filter ✕</Button>}
      </div>
      {state.data === null && state.loading ? <Skeleton className="h-64 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : (<>
          <div className="grid grid-cols-2 gap-3 md:max-w-lg"><StatCard label="Matching records" value={state.data.total.toLocaleString("en-NG")} /><StatCard label="Sum of amounts" value={formatNaira(state.data.totalAmountKobo)} hint="Of every record matching these filters" /></div>
          {state.data.items.length === 0 ? <EmptyState title="No transactions match" /> : (
            <TableWrap><Table>
              <THead><tr><TH>When</TH><TH>Type</TH><TH>User</TH><TH className="text-right">Amount</TH><TH>Status</TH><TH>Reference</TH></tr></THead>
              <TBody>{state.data.items.map(t => (
                <TR key={t.id}>
                  <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(t.createdAt)}</TD><TD>{txLabel(t.type)}</TD>
                  <TD>{t.user?.id ? <><button type="button" className="text-brand-ink hover:underline" title="Show only this user" onClick={() => set({ userId: t.user.id })}>@{t.user.username}</button> <Link className="text-meta text-muted-foreground hover:underline" href={`/admin/users/${t.user.id}`}>open</Link></> : "—"}</TD>
                  <TD className="text-right font-semibold tabular-nums">{formatNaira(t.amountKobo)}</TD><TD><StatusBadge status={t.status} /></TD>
                  <TD className="max-w-[220px] truncate text-meta text-muted-foreground" title={t.reference}>{t.reference}</TD>
                </TR>))}</TBody>
            </Table></TableWrap>)}
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
      <PickAdvertiser open={pick} onClose={() => setPick(false)} onPick={a => { setPick(false); setTarget(a); }} />
      <ManualDepositDialog target={target} onClose={() => setTarget(null)} onDone={state.reload} />
    </div>
  );
}

function FromUrl() { return <Transactions key={useSearchParams().toString()} />; }
export default function Page() { return <Suspense fallback={<Skeleton className="h-64 w-full rounded-card" />}><FromUrl /></Suspense>; }
