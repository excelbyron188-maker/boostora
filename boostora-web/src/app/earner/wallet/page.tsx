"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowDownToLine, ArrowUpRight, Landmark, Receipt } from "lucide-react";
import { BalanceCard } from "@/components/app/balance-card";
import { StatusBadge } from "@/components/app/status-badge";
import { SectionHeading } from "@/components/app/section-heading";
import { EarningsOverview } from "@/components/earner/earnings-overview";
import { ListSkeleton } from "@/components/earner/loadable";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { getTransactions, getWalletSummary, type WalletTransaction } from "@/lib/earner-api";
import { formatDateTime, isCredit, txLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { errorMessage, useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

export default function WalletPage() {
  const { toast } = useToast();
  const wallet = useApi(s => getWalletSummary(s), []);
  const [items, setItems] = React.useState<WalletTransaction[]>([]);
  const [page, setPage] = React.useState(1);
  const [pages, setPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [moreLoading, setMoreLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true); setError(null);
    getTransactions(1, ctrl.signal)
      .then(d => { setItems(d.items); setPage(1); setPages(d.pages); setLoading(false); })
      .catch(e => { if (ctrl.signal.aborted || (e as Error).name === "AbortError") return; setError(errorMessage(e)); setLoading(false); });
    return () => ctrl.abort();
  }, [tick]);

  async function more() {
    setMoreLoading(true);
    try { const d = await getTransactions(page + 1); setItems(p => { const seen = new Set(p.map(i => i.id)); return [...p, ...d.items.filter(i => !seen.has(i.id))]; }); setPage(d.page); setPages(d.pages); }
    catch (e) { toast({ kind: "error", title: "Could not load more", message: errorMessage(e) }); } finally { setMoreLoading(false); }
  }

  const w = wallet.data;
  return (
    <div className="space-y-5">
      <PageHeader title="Wallet" />
      {w === null && wallet.loading ? <Skeleton className="h-[188px] w-full rounded-[24px]" />
        : w === null ? <ErrorState title="Could not load your wallet" message={wallet.error?.message} onRetry={wallet.reload} />
        : (
          <>
            <BalanceCard label="Available balance" balanceKobo={w.availableBalanceKobo}
              secondary={[{ label: "Pending rewards", kobo: w.pendingTaskRewardKobo }, { label: "In withdrawals", kobo: w.pendingWithdrawalKobo }]}
              actions={<Button asChild size="sm"><Link href="/earner/wallet/withdrawals"><ArrowDownToLine className="h-4 w-4" aria-hidden />Withdraw</Link></Button>} />
            <p className="-mt-2 text-meta text-muted-foreground">Pending rewards are not spendable until a reviewer approves them. Money in a pending withdrawal is set aside until it is paid or rejected.</p>
          </>
        )}

      <div className="grid grid-cols-2 gap-2.5">
        <Button asChild variant="soft" block><Link href="/earner/wallet/withdrawals"><Receipt className="h-4 w-4" aria-hidden />Withdrawals</Link></Button>
        <Button asChild variant="soft" block><Link href="/earner/wallet/bank-accounts"><Landmark className="h-4 w-4" aria-hidden />Bank accounts</Link></Button>
      </div>

      <EarningsOverview />

      <section>
        <SectionHeading title="Transactions" />
        {loading ? <ListSkeleton rows={5} height="h-16" />
          : error && items.length === 0 ? <ErrorState message={error} onRetry={() => setTick(t => t + 1)} />
          : items.length === 0 ? <EmptyState icon={Receipt} title="No transactions yet" message="Rewards, commissions and withdrawals will be listed here." />
          : (
            <>
              <ul className="divide-y divide-border rounded-card border border-border bg-card">
                {items.map(t => {
                  const credit = isCredit(t.type, t.amountKobo);
                  const Icon = credit ? ArrowDownLeft : ArrowUpRight;
                  return (
                    <li key={t.id} className="flex items-center gap-3 p-3.5">
                      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", credit ? "bg-success/10 text-success" : "bg-subtle text-muted-foreground")}><Icon className="h-5 w-5" aria-hidden /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body font-semibold">{txLabel(t.type)}</p>
                        <p className="truncate text-meta text-muted-foreground">{t.description} · {formatDateTime(t.createdAt)}</p>
                        <p className="truncate text-meta text-muted-foreground">Ref {t.reference}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className={cn("text-title font-bold tabular-nums", credit ? "text-success" : "text-foreground")}>{credit ? "+" : "−"}{formatNaira(Math.abs(t.amountKobo), { hideKobo: true })}</span>
                        {t.status !== "COMPLETED" && <StatusBadge status={t.status} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {page < pages && <Button variant="outline" block className="mt-3" loading={moreLoading} onClick={more}>Show more</Button>}
            </>
          )}
      </section>
    </div>
  );
}
