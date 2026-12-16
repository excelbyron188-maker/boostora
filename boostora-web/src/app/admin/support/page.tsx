"use client";
import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/app/status-badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Chips, Pager, SearchBox, TableWrap, useRun } from "@/components/admin/kit";
import { getContactRequests, getTickets, markContactHandled } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime, humanize, timeAgo } from "@/lib/format";

function Tickets({ initialQuery }: { initialQuery: string }) {
  const [status, setStatus] = React.useState(initialQuery ? "" : "OPEN"); const [page, setPage] = React.useState(1);
  const [q, setQ] = React.useState(initialQuery);
  const search = q.length >= 2 ? q : "";
  const shown = search ? status : status || "OPEN"; // "All" exists only while searching
  const state = useApi(s => getTickets(shown, page, s, search), [shown, page, search]);
  const unsupported = !!search && !!state.data && !state.loading && state.data.q !== search; // an older API ignores the search
  return (<div className="space-y-3">
    <SearchBox value={q} onChange={v => { setQ(v); setPage(1); if (v.length >= 2 && !search) setStatus(""); }} placeholder="Subject or username (2+ characters)" />
    <Chips value={shown} onChange={s => { setStatus(s); setPage(1); }} options={[...(search ? [{ value: "", label: "All" }] : []), ...["OPEN", "IN_PROGRESS", "AWAITING_USER", "RESOLVED", "CLOSED"].map(s => ({ value: s, label: humanize(s) }))]} />
    {state.data === null && state.loading ? <Skeleton className="h-40 w-full rounded-card" /> : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
      : unsupported ? <ErrorState message="Ticket search needs the updated API. Clear the search to see tickets." />
      : state.data.items.length === 0 ? <EmptyState title={search ? "No tickets match" : "No tickets here"} /> : (<>
        <TableWrap><Table><THead><tr><TH>Ticket</TH><TH>From</TH><TH>Status</TH><TH className="text-right">Messages</TH><TH>Last activity</TH></tr></THead>
          <TBody>{state.data.items.map(t => (<TR key={t.id}>
            <TD><Link href={`/admin/support/${t.id}`} className="font-semibold text-brand-ink hover:underline">{t.subject}</Link><div className="text-meta text-muted-foreground">{humanize(t.category)}</div></TD>
            <TD>@{t.user?.username}<div className="text-meta text-muted-foreground">{humanize(t.user?.accountType ?? "")}</div></TD><TD><StatusBadge status={t.status} /></TD>
            <TD className="text-right tabular-nums">{t._count?.messages}</TD><TD className="whitespace-nowrap text-muted-foreground">{timeAgo(t.lastMessageAt)}</TD></TR>))}</TBody></Table></TableWrap>
        <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} /></>)}
  </div>);
}

function Contacts() {
  const [status, setStatus] = React.useState("NEW"); const [page, setPage] = React.useState(1);
  const state = useApi(s => getContactRequests(status, page, s), [status, page]);
  const { run } = useRun();
  return (<div className="space-y-3">
    <Chips value={status} onChange={s => { setStatus(s); setPage(1); }} options={[{ value: "NEW", label: "New" }, { value: "HANDLED", label: "Handled" }]} />
    {state.data === null && state.loading ? <Skeleton className="h-40 w-full rounded-card" /> : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
      : state.data.items.length === 0 ? <EmptyState title="No contact messages" /> : (<>
        <ul className="space-y-2">{state.data.items.map(c => (
          <li key={c.id} className="rounded-card border border-border bg-card p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{c.name} <span className="font-normal text-muted-foreground">· {c.email}</span></p>{c.subject && <p className="text-small text-muted-foreground">{c.subject}</p>}</div>
              <div className="flex items-center gap-2"><span className="text-small text-muted-foreground">{formatDateTime(c.createdAt)}</span>{c.status === "NEW" && <Button size="sm" variant="outline" onClick={() => run(c.id, () => markContactHandled(c.id), "Marked as handled", state.reload)}>Mark handled</Button>}</div></div>
            <p className="mt-2 whitespace-pre-wrap text-body">{c.message}</p>
            <a className="mt-2 inline-block text-small font-medium text-brand-link hover:underline" href={`mailto:${c.email}`}>Reply by email</a></li>))}</ul>
        <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} /></>)}
  </div>);
}

function Support() {
  const initialQuery = useSearchParams().get("q") ?? "";
  const [tab, setTab] = React.useState("tickets");
  return (<div className="space-y-4">
    <PageHeader title="Support" description="Manage support conversations, assign tickets and review public contact requests." />
    <Chips value={tab} onChange={setTab} options={[{ value: "tickets", label: "Tickets" }, { value: "contact", label: "Contact messages" }]} />
    {tab === "tickets" ? <Tickets initialQuery={initialQuery} /> : <Contacts />}
  </div>);
}

function FromUrl() { return <Support key={useSearchParams().toString()} />; }
export default function Page() { return <Suspense fallback={<Skeleton className="h-64 w-full rounded-card" />}><FromUrl /></Suspense>; }
