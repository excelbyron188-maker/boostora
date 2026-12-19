"use client";
import * as React from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { StatusBadge } from "@/components/app/status-badge";
import { StatCard } from "@/components/app/stat-card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Chips, FilterSelect, Pager, ReasonDialog, Section, TableWrap, useFilters, useRun } from "@/components/admin/kit";
import { getDuplicates, getFlags, getMonitorSummary, resolveFlag, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { riskTone } from "@/lib/admin-rules";
import { formatDateTime, humanize } from "@/lib/format";

function Duplicates() {
  const [kind, setKind] = React.useState("screenshot");
  const state = useApi<R>(s => getDuplicates(kind, s), [kind]);
  return (
    <Section title="Same proof used by several earners" actions={<Chips value={kind} onChange={setKind} options={[{ value: "screenshot", label: "Screenshot" }, { value: "link", label: "Link" }, { value: "username", label: "Username" }, { value: "ip", label: "IP address" }]} />}>
      {state.data === null && state.loading ? <Skeleton className="h-24 w-full rounded-card" /> : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : !state.data.groups?.length ? <EmptyState title="No duplicates found" message={`Nothing in the last ${state.data.days} days.`} />
        : <TableWrap><Table><THead><tr><TH>{kind === "screenshot" ? "Screenshot fingerprint" : humanize(kind)}</TH><TH className="text-right">Submissions</TH><TH className="text-right">Earners</TH><TH>Who</TH><TH>Last seen</TH></tr></THead>
            <TBody>{state.data.groups.map((g: R, i: number) => (
              <TR key={i}><TD className="max-w-[220px] truncate font-mono text-small" title={g.value}>{kind === "screenshot" ? String(g.value).slice(0, 12) + "…" : g.value}</TD>
                <TD className="text-right tabular-nums">{g.submissions}</TD><TD className="text-right tabular-nums">{g.distinctEarners}</TD>
                <TD>{(g.earners ?? []).map((e: R) => <Link key={e.userId} href={`/admin/users/${e.userId}`} className="mr-2 text-brand-ink hover:underline">@{e.username}</Link>)}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(g.lastSeenAt)}</TD></TR>))}</TBody></Table></TableWrap>}
    </Section>
  );
}

export default function Flags() {
  const { f, set, page, setPage } = useFilters({ status: "OPEN", severity: "" });
  const state = useApi(s => getFlags({ ...f, page }, s), [f.status, f.severity, page]);
  const summary = useApi<R>(s => getMonitorSummary(s));
  const { run } = useRun();
  const [confirm, setConfirm] = React.useState<R | null>(null);
  const [dismiss, setDismiss] = React.useState<R | null>(null);
  return (
    <div className="space-y-5">
      <PageHeader title="Fraud flags" description="Flags come from fixed rules (duplicate proof, shared IPs, repeated rejections). They are prompts to look closer, not verdicts." />
      {summary.data && <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="High-risk waiting" value={String(summary.data.pendingSubmissions.highRisk)} /><StatCard label="Flagged submissions waiting" value={String(summary.data.pendingSubmissions.flagged)} />
        <StatCard label="Restricted earners" value={String(summary.data.restrictedEarners)} /><StatCard label="Flags confirmed (7 days)" value={String(summary.data.last7Days.flagsConfirmed)} /></div>}
      <div className="flex flex-wrap gap-2"><Chips value={f.status} onChange={status => set({ status })} options={["OPEN", "CONFIRMED", "DISMISSED"].map(s => ({ value: s, label: humanize(s) }))} />
        <FilterSelect label="Severity" value={f.severity} onChange={severity => set({ severity })} options={[{ value: "", label: "Any severity" }, { value: "HIGH", label: "High" }, { value: "MEDIUM", label: "Medium" }, { value: "LOW", label: "Low" }]} /></div>
      {state.data === null && state.loading ? <Skeleton className="h-48 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title="No flags here" />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>Flag</TH><TH>Earner</TH><TH>Severity</TH><TH>Status</TH><TH>Raised</TH><TH /></tr></THead>
            <TBody>{state.data.items.map(x => (
              <TR key={x.id}>
                <TD><div className="font-semibold">{humanize(x.type)}</div><div className="max-w-[320px] text-small text-muted-foreground">{x.summary}</div>{x.resolutionNote && <div className="text-meta text-muted-foreground">Note: {x.resolutionNote}</div>}</TD>
                <TD><Link href={`/admin/users/${x.userId}`} className="text-brand-ink hover:underline">Open earner</Link></TD>
                <TD><Badge tone={riskTone(x.severity)}>{humanize(x.severity)}</Badge></TD><TD><StatusBadge status={x.status} /></TD>
                <TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(x.createdAt)}</TD>
                <TD><div className="flex flex-wrap gap-1.5">{x.submissionId && <Button size="sm" variant="outline" asChild><Link href={`/admin/review/${x.submissionId}`}>Submission</Link></Button>}
                  {x.status === "OPEN" && <><Button size="sm" onClick={() => setConfirm(x)}>Confirm</Button><Button size="sm" variant="outline" onClick={() => setDismiss(x)}>Dismiss</Button></>}</div></TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
      <Duplicates />
      <Alert tone="info">To restrict a suspicious earner, open them from here and use “Restrict” on their user page.</Alert>
      <ConfirmDialog open={!!confirm} onOpenChange={o => !o && setConfirm(null)} title="Confirm this flag?" description="This records that the suspicion was correct. It raises the earner’s risk level." confirmLabel="Confirm flag"
        onConfirm={async () => { const x = confirm!; setConfirm(null); await run(x.id, () => resolveFlag(x.id, "CONFIRM"), "Flag confirmed", () => { state.reload(); summary.reload(); }); }} />
      <ReasonDialog open={!!dismiss} onOpenChange={o => !o && setDismiss(null)} title="Dismiss this flag?" label="Why is it not a problem?" min={3} confirmLabel="Dismiss" onSubmit={n => run(dismiss!.id, () => resolveFlag(dismiss!.id, "DISMISS", n), "Flag dismissed", () => { state.reload(); summary.reload(); })} />
    </div>
  );
}
