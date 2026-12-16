"use client";
import * as React from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { ListSkeleton } from "@/components/earner/loadable";
import { ProofImage } from "@/components/earner/proof-image";
import { ScreenHeader } from "@/components/earner/screen-header";
import { PlatformChip } from "@/components/earner/task-card";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { cancelSubmission, getHistory, getTaskSummary, type HistoryItem, type SubmissionStatus } from "@/lib/earner-api";
import { formatDate, formatDateTime, humanize, platformLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { errorMessage, useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const TABS: { key: SubmissionStatus | "ALL"; label: string }[] = [{ key: "ALL", label: "All" }, { key: "PENDING", label: "In review" }, { key: "APPROVED", label: "Approved" }, { key: "REJECTED", label: "Rejected" }, { key: "CANCELLED", label: "Cancelled" }];

export default function HistoryPage() {
  const { toast } = useToast();
  const [tab, setTab] = React.useState<SubmissionStatus | "ALL">("ALL");
  const summary = useApi(s => getTaskSummary(s), []);
  const [items, setItems] = React.useState<HistoryItem[]>([]);
  const [page, setPage] = React.useState(1);
  const [pages, setPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [moreLoading, setMoreLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const [open, setOpen] = React.useState<HistoryItem | null>(null);
  const [confirmCancel, setConfirmCancel] = React.useState<HistoryItem | null>(null);
  const [cancelling, setCancelling] = React.useState(false);
  const status = tab === "ALL" ? undefined : tab;

  React.useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true); setError(null);
    getHistory(status, 1, ctrl.signal)
      .then(d => { setItems(d.items); setPage(1); setPages(d.pages); setLoading(false); })
      .catch(e => { if (ctrl.signal.aborted || (e as Error).name === "AbortError") return; setError(errorMessage(e)); setLoading(false); });
    return () => ctrl.abort();
  }, [status, tick]);

  async function more() {
    setMoreLoading(true);
    try { const d = await getHistory(status, page + 1); setItems(p => { const seen = new Set(p.map(i => i.id)); return [...p, ...d.items.filter(i => !seen.has(i.id))]; }); setPage(d.page); setPages(d.pages); }
    catch (e) { toast({ kind: "error", title: "Could not load more", message: errorMessage(e) }); } finally { setMoreLoading(false); }
  }

  async function doCancel() {
    if (!confirmCancel) return;
    setCancelling(true);
    try { await cancelSubmission(confirmCancel.id); toast({ kind: "success", title: "Submission cancelled" }); setConfirmCancel(null); setOpen(null); setTick(t => t + 1); summary.reload(); }
    catch (e) { toast({ kind: "error", title: "Could not cancel", message: errorMessage(e) }); setConfirmCancel(null); setTick(t => t + 1); }
    finally { setCancelling(false); }
  }

  const counts = summary.data?.counts ?? {};
  return (
    <div className="space-y-4">
      <ScreenHeader title="Task history" backHref="/earner/tasks" />
      {summary.data && (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-brand-pale p-3"><p className="text-meta text-muted-foreground">Approved rewards</p><p className="text-title font-bold tabular-nums text-brand-ink">{formatNaira(summary.data.approvedRewardKobo, { hideKobo: true })}</p></div>
          <div className="rounded-2xl bg-subtle p-3"><p className="text-meta text-muted-foreground">Waiting for review</p><p className="text-title font-bold tabular-nums">{formatNaira(summary.data.pendingRewardKobo, { hideKobo: true })}</p></div>
        </div>
      )}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none" role="tablist" aria-label="Filter by status">
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-small font-semibold", tab === t.key ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card hover:bg-subtle")}>
            {t.label}{t.key !== "ALL" && counts[t.key] ? ` · ${counts[t.key]}` : ""}
          </button>
        ))}
      </div>

      {loading ? <ListSkeleton />
        : error && items.length === 0 ? <ErrorState message={error} onRetry={() => setTick(t => t + 1)} />
        : items.length === 0 ? <EmptyState icon={History} title="Nothing here yet" message={tab === "ALL" ? "Tasks you submit will show up here with their review result." : "No submissions with this status."} action={<Button asChild size="sm"><Link href="/earner/tasks">Browse tasks</Link></Button>} />
        : (
          <>
            <ul className="space-y-2.5">
              {items.map(i => (
                <li key={i.id}>
                  <button type="button" onClick={() => setOpen(i)} className="block w-full text-left">
                    <Card className="flex items-center gap-3 p-3.5">
                      <PlatformChip platform={i.task.platform} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-title font-semibold">{i.task.title}</p>
                        <p className="text-meta text-muted-foreground">{platformLabel(i.task.platform)} · {formatDate(i.createdAt)}</p>
                        {i.status === "REJECTED" && i.reviewReason && <p className="mt-0.5 line-clamp-1 text-meta text-error">{i.reviewReason}</p>}
                      </div>
                      <div className="flex flex-col items-end gap-1"><span className="text-title font-bold tabular-nums text-brand-link">{formatNaira(i.rewardKobo, { hideKobo: true })}</span><StatusBadge status={i.status} /></div>
                    </Card>
                  </button>
                </li>
              ))}
            </ul>
            {page < pages && <Button variant="outline" block loading={moreLoading} onClick={more}>Show more</Button>}
          </>
        )}

      <Dialog open={!!open} onOpenChange={o => !o && setOpen(null)}>
        {open && (
          <DialogContent variant="sheet" title={open.task.title} description={`${platformLabel(open.task.platform)} · ${humanize(open.task.engagementType)}`}>
            <div className="space-y-3.5">
              <div className="flex items-center justify-between"><StatusBadge status={open.status} /><span className="text-title font-bold tabular-nums text-brand-link">{formatNaira(open.rewardKobo, { hideKobo: true })}</span></div>
              <dl className="grid grid-cols-2 gap-2 text-small">
                <div><dt className="text-muted-foreground">Submitted</dt><dd className="font-medium">{formatDateTime(open.createdAt)}</dd></div>
                <div><dt className="text-muted-foreground">Reviewed</dt><dd className="font-medium">{formatDateTime(open.reviewedAt)}</dd></div>
              </dl>
              {open.status === "REJECTED" && <Alert tone="error" title={open.blocksResubmission ? "Rejected — closed for you" : "Why it was rejected"}>{open.reviewReason ?? "No reason was given."}</Alert>}
              {open.status === "APPROVED" && <Alert tone="success">Reward credited to your wallet.</Alert>}
              {open.status === "PENDING" && <Alert tone="info">A reviewer will check your proof. You can cancel while it is waiting, which gives the spot back.</Alert>}
              <div className="space-y-2">
                <p className="text-small font-semibold">Your proof</p>
                {open.proofText && <p className="text-small">Username: <span className="font-semibold">{open.proofText}</span></p>}
                {open.proofUrl && <p className="break-all text-small">Link: {open.proofUrl}</p>}
                {open.proofFileKey && <ProofImage fileKey={open.proofFileKey} />}
              </div>
              <div className="flex gap-2">
                {open.status === "PENDING" && <Button variant="outline" block onClick={() => setConfirmCancel(open)}>Cancel submission</Button>}
                {open.status === "REJECTED" && !open.blocksResubmission && <Button asChild block><Link href={`/earner/tasks/${open.taskId}`}>Open task</Link></Button>}
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
      <ConfirmDialog open={!!confirmCancel} onOpenChange={o => !o && setConfirmCancel(null)} title="Cancel this submission?" description="You will not be paid for it. You may be able to submit the task again if attempts remain." confirmLabel="Cancel submission" danger loading={cancelling} onConfirm={doCancel} />
    </div>
  );
}
