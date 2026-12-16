"use client";
import * as React from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Pager, SearchBox, TableWrap, useFilters } from "@/components/admin/kit";
import { getAuditLogs } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime } from "@/lib/format";

export default function AuditLogs() {
  const { f, set, page, setPage } = useFilters({ action: "", entityType: "", entityId: "", actorId: "", from: "", to: "" });
  const state = useApi(s => getAuditLogs({ ...f, page }, s), [f.action, f.entityType, f.entityId, f.actorId, f.from, f.to, page]);
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <div className="space-y-4">
      <PageHeader title="Audit logs" description="A permanent record of who did what. Entries cannot be edited here." />
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-[180px] flex-1" value={f.action} onChange={action => set({ action: action.toUpperCase() })} placeholder="Exact action, e.g. WITHDRAWAL_PAID" />
        <SearchBox className="min-w-[160px]" value={f.entityType} onChange={entityType => set({ entityType })} placeholder="Record type, e.g. User" />
        <SearchBox className="min-w-[160px]" value={f.entityId} onChange={entityId => set({ entityId })} placeholder="Record ID" />
        <SearchBox className="min-w-[160px]" value={f.actorId} onChange={actorId => set({ actorId })} placeholder="Person ID" />
        <div className="flex items-center gap-1.5"><Input aria-label="From date" type="date" className="h-10 w-[150px]" value={f.from} onChange={e => set({ from: e.target.value })} /><span className="text-muted-foreground">to</span><Input aria-label="To date" type="date" className="h-10 w-[150px]" value={f.to} onChange={e => set({ to: e.target.value })} /></div>
      </div>
      {state.data === null && state.loading ? <Skeleton className="h-64 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title="No log entries match" />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>When</TH><TH>Action</TH><TH>Record</TH><TH>By</TH><TH>IP</TH><TH /></tr></THead>
            <TBody>{state.data.items.map(l => (<React.Fragment key={l.id}>
              <TR><TD className="whitespace-nowrap text-muted-foreground">{formatDateTime(l.createdAt)}</TD><TD className="font-mono text-small">{l.action}</TD>
                <TD className="text-small">{l.entityType ?? "—"}{l.entityId && <div className="max-w-[160px] truncate font-mono text-meta text-muted-foreground" title={l.entityId}>{l.entityId}</div>}</TD>
                <TD className="max-w-[120px] truncate font-mono text-meta text-muted-foreground" title={l.actorId ?? ""}>{l.actorId ?? "system"}</TD><TD className="text-meta text-muted-foreground">{l.ipAddress ?? "—"}</TD>
                <TD>{l.details && <button type="button" className="text-small font-medium text-brand-link hover:underline" onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? "Hide" : "Details"}</button>}</TD></TR>
              {open === l.id && <tr><td colSpan={6} className="bg-subtle px-4 py-2"><pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words text-small">{JSON.stringify(l.details, null, 2)}</pre></td></tr>}
            </React.Fragment>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
    </div>
  );
}
