"use client";
import * as React from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Chips, Pager, TableWrap, useRun } from "@/components/admin/kit";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { getEmailOutbox, retryEmail, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime, humanize } from "@/lib/format";

export default function EmailDeliveryPage() {
  const [status, setStatus] = React.useState(""); const [page, setPage] = React.useState(1);
  const state = useApi<Awaited<ReturnType<typeof getEmailOutbox>>>(s => getEmailOutbox(status, page, s), [status, page]);
  const { busy, run } = useRun();
  return <div className="space-y-4"><PageHeader title="Email delivery" description="Persistent Brevo/Resend outbox, delivery results, provider failures and retry controls." />
    <div className="flex flex-wrap gap-2">{Object.entries(state.data?.counts ?? {}).map(([k,v]) => <span key={k} className="rounded-full border border-border px-3 py-1 text-small">{humanize(k)}: {v}</span>)}</div>
    <Chips value={status} onChange={v => { setStatus(v); setPage(1); }} options={[{value:"",label:"All"}, ...["PENDING","SENDING","SENT","DELIVERED","DELAYED","BOUNCED","COMPLAINED","FAILED","EXPIRED"].map(v => ({value:v,label:humanize(v)}))]} />
    {state.loading && !state.data ? <Skeleton className="h-48 w-full rounded-card" /> : state.error && !state.data ? <ErrorState message={state.error.message} onRetry={state.reload} /> : !state.data?.items.length ? <EmptyState title="No email records" message="New verification, password-reset and notification emails will appear here." /> : <><TableWrap><Table><THead><tr><TH>Recipient</TH><TH>Subject</TH><TH>Status</TH><TH>Attempts</TH><TH>Created</TH><TH>Action</TH></tr></THead><TBody>{state.data.items.map((m: R) => <TR key={m.id}><TD className="max-w-48 truncate">{m.recipient}</TD><TD><span className="font-medium">{m.subject}</span><div className="text-meta text-muted-foreground">{m.category}</div>{m.lastError && <div className="max-w-64 text-meta text-red-700">{m.lastError}</div>}</TD><TD>{humanize(m.status)}</TD><TD>{m.attempts}/{m.maxAttempts}</TD><TD className="whitespace-nowrap">{formatDateTime(m.createdAt)}</TD><TD>{m.status === "FAILED" && <Button size="sm" variant="outline" loading={busy === m.id} onClick={() => run(m.id, () => retryEmail(m.id), "Email queued for retry", state.reload)}>Retry</Button>}</TD></TR>)}</TBody></Table></TableWrap><Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} /></>}
  </div>;
}
