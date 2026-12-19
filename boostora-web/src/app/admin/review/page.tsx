"use client";
import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { StatCard } from "@/components/app/stat-card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Chips, FilterSelect, Pager, SearchBox, TableWrap, useFilters } from "@/components/admin/kit";
import { getReviewQueue } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { riskTone } from "@/lib/admin-rules";
import { formatNaira } from "@/lib/money";
import { humanize, platformLabel, timeAgo } from "@/lib/format";

function Queue() {
  const sp = useSearchParams();
  const { f, set, page, setPage } = useFilters({ status: sp.get("status") ?? "PENDING", platform: "", riskLevel: "", flagged: sp.get("flagged") ?? "", q: "", sort: "oldest", userId: sp.get("userId") ?? "" });
  const state = useApi(s => getReviewQueue({ ...f, page }, s), [f.status, f.platform, f.riskLevel, f.flagged, f.q, f.sort, f.userId, page]);
  return (
    <div className="space-y-4">
      <PageHeader title="Task review" description="Check each earner’s proof, then approve or reject. Approved rewards are credited once." actions={<Button variant="outline" size="sm" asChild><Link href="/admin/review/flags"><ShieldAlert className="h-4 w-4" />Fraud flags</Link></Button>} />
      {state.data && <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 md:max-w-lg"><StatCard label="Waiting" value={String(state.data.stats.pendingTotal)} /><StatCard label="Waiting with flags" value={String(state.data.stats.pendingFlagged)} /></div>}
      <Chips value={f.status} onChange={status => set({ status })} options={["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map(s => ({ value: s, label: humanize(s) }))} />
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-[220px] flex-1" value={f.q} onChange={q => set({ q })} placeholder="Earner username, email or task" />
        <FilterSelect label="Platform" value={f.platform} onChange={platform => set({ platform })} options={[{ value: "", label: "All platforms" }, ...["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"].map(p => ({ value: p, label: platformLabel(p) }))]} />
        <FilterSelect label="Risk" value={f.riskLevel} onChange={riskLevel => set({ riskLevel, flagged: "" })} options={[{ value: "", label: "Any risk" }, { value: "HIGH", label: "High" }, { value: "MEDIUM", label: "Medium" }, { value: "LOW", label: "Low" }]} />
        <FilterSelect label="Order" value={f.sort} onChange={sort => set({ sort })} options={[{ value: "oldest", label: "Oldest first" }, { value: "newest", label: "Newest first" }, { value: "risk", label: "Highest risk first" }]} />
        {f.userId && <Button variant="soft" size="sm" onClick={() => set({ userId: "" })}>One earner only ✕</Button>}
        {f.flagged === "true" && <Button variant="soft" size="sm" onClick={() => set({ flagged: "" })}>Flagged only ✕</Button>}
      </div>
      {state.data === null && state.loading ? <Skeleton className="h-64 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title="Nothing here" message={f.status === "PENDING" ? "No submissions are waiting for review." : "No submissions match."} />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>Task</TH><TH>Earner</TH><TH>Proof</TH><TH className="text-right">Reward</TH><TH>Risk</TH><TH>Status</TH><TH>Submitted</TH></tr></THead>
            <TBody>{state.data.items.map(s => (
              <TR key={s.id}>
                <TD><Link href={`/admin/review/${s.id}`} className="font-semibold text-brand-ink hover:underline">{s.task?.title}</Link><div className="text-meta text-muted-foreground">{platformLabel(s.task?.platform ?? "")} · {humanize(s.task?.engagementType ?? "")}</div></TD>
                <TD>@{s.user?.username}{s.user?.status !== "ACTIVE" && <div className="text-meta text-error">{humanize(s.user?.status ?? "")}</div>}</TD>
                <TD className="text-small text-muted-foreground">{[s.proof.hasScreenshot && "Screenshot", s.proof.hasLink && "Link", s.proof.username && "Username"].filter(Boolean).join(", ") || "—"}</TD>
                <TD className="text-right tabular-nums">{formatNaira(s.rewardKobo)}</TD>
                <TD>{s.flagCount > 0 ? <Badge tone={riskTone(s.riskLevel)}>{humanize(s.riskLevel)} · {s.flagCount} flag{s.flagCount > 1 ? "s" : ""}</Badge> : <span className="text-muted-foreground">None</span>}</TD>
                <TD><StatusBadge status={s.status} />{s.reviewCode && s.status === "REJECTED" && <div className="mt-1 text-meta text-muted-foreground">{humanize(s.reviewCode)}</div>}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{timeAgo(s.createdAt)}</TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
    </div>
  );
}
export default function Page() { return <Suspense fallback={<Skeleton className="h-64 w-full rounded-card" />}><Queue /></Suspense>; }
