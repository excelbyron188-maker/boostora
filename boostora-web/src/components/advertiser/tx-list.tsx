"use client";
import * as React from "react";
import { ArrowDownLeft, ArrowUpRight, Receipt } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { ListSkeleton } from "@/components/earner/loadable";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { getTransactionsByType } from "@/lib/advertiser-api";
import type { WalletTransaction } from "@/lib/earner-api";
import { formatDateTime, isCredit, txLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { usePaged } from "@/lib/use-paged";
import { cn } from "@/lib/utils";

/** Wallet transactions (optionally one type). Tap a row for its full details and reference. */
export function TransactionList({ type, emptyTitle, emptyMessage }: { type?: string; emptyTitle: string; emptyMessage: string }) {
  const list = usePaged<WalletTransaction>((p, s) => getTransactionsByType(type, p, s), [type]);
  const [open, setOpen] = React.useState<WalletTransaction | null>(null);
  if (list.loading) return <ListSkeleton rows={5} height="h-16" />;
  if (list.error && list.items.length === 0) return <ErrorState message={list.error} onRetry={list.reload} />;
  if (list.items.length === 0) return <EmptyState icon={Receipt} title={emptyTitle} message={emptyMessage} />;
  return (
    <>
      <ul className="divide-y divide-border rounded-card border border-border bg-card">
        {list.items.map(t => {
          const credit = isCredit(t.type, t.amountKobo);
          const Icon = credit ? ArrowDownLeft : ArrowUpRight;
          return (
            <li key={t.id}>
              <button type="button" onClick={() => setOpen(t)} className="flex w-full items-center gap-3 p-3.5 text-left hover:bg-subtle">
                <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", credit ? "bg-success/10 text-success" : "bg-subtle text-muted-foreground")}><Icon className="h-5 w-5" aria-hidden /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold">{txLabel(t.type)}</span><span className="block truncate text-meta text-muted-foreground">{t.description}</span><span className="block text-meta text-muted-foreground">{formatDateTime(t.createdAt)}</span></span>
                <span className="flex flex-col items-end gap-1"><span className={cn("text-title font-bold tabular-nums", credit ? "text-success" : "text-foreground")}>{credit ? "+" : "−"}{formatNaira(Math.abs(t.amountKobo), { hideKobo: true })}</span>{t.status !== "COMPLETED" && <StatusBadge status={t.status} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {list.hasMore && <Button variant="outline" block className="mt-3" loading={list.moreLoading} onClick={list.more}>Show more</Button>}
      <Dialog open={open !== null} onOpenChange={o => !o && setOpen(null)}>
        <DialogContent variant="sheet" title={open ? txLabel(open.type) : "Transaction"} description={open?.description}>
          {open && (
            <dl className="space-y-2.5 text-body">
              <D label="Amount" value={formatNaira(Math.abs(open.amountKobo))} /><D label="Status" value={<StatusBadge status={open.status} />} />
              <D label="Date" value={formatDateTime(open.createdAt)} /><D label="Reference" value={<span className="break-all font-mono text-small">{open.reference}</span>} />
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
const D = ({ label, value }: { label: string; value: React.ReactNode }) => <div className="flex items-center justify-between gap-4"><dt className="text-small text-muted-foreground">{label}</dt><dd className="text-right font-medium">{value}</dd></div>;
