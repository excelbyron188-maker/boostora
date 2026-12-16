"use client";
import Link from "next/link";
import { Receipt, Landmark, ArrowDownToLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BalanceCard } from "@/components/app/balance-card";
import { SectionHeading } from "@/components/app/section-heading";
import { TransactionList } from "@/components/advertiser/tx-list";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { getCampaignSummary } from "@/lib/advertiser-api";
import { KorapayDepositForm } from "@/components/advertiser/korapay-deposit-form";
import { getWalletSummary } from "@/lib/earner-api";
import { useApi } from "@/lib/use-api";

export default function AdvertiserWalletPage() {
  const wallet = useApi(s => getWalletSummary(s), []);
  const summary = useApi(s => getCampaignSummary(s), []);
  const w = wallet.data;
  return (
    <div className="space-y-5">
      <PageHeader title="Wallet" />
      {w === null && wallet.loading ? <Skeleton className="h-[188px] w-full rounded-[24px]" />
        : w === null ? <ErrorState title="Could not load your wallet" message={wallet.error?.message} onRetry={wallet.reload} />
        : <BalanceCard label="Available balance" balanceKobo={w.availableBalanceKobo} secondary={[{ label: "Held for campaigns", kobo: summary.data?.expenditure.heldKobo ?? 0 }, { label: "Net spend", kobo: summary.data?.expenditure.netSpendKobo ?? 0 }]} />}

      {w && (w.heldRecentDepositKobo ?? 0) > 0 && <div className="rounded-2xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-950">
        <p className="font-semibold">Recent deposits on hold</p>
        <p>{`₦${((w.heldRecentDepositKobo ?? 0) / 100).toLocaleString("en-NG")} is temporarily unavailable for withdrawal.`}</p>
        {w.nextDepositHoldReleaseAt && <p className="mt-1">Next release: {new Date(w.nextDepositHoldReleaseAt).toLocaleString("en-NG")}</p>}
        <p className="mt-1">Available to withdraw: {`₦${((w.withdrawableBalanceKobo ?? 0) / 100).toLocaleString("en-NG")}`}</p>
      </div>}
      <KorapayDepositForm />
      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="soft" block><Link href="/advertiser/wallet/bank-accounts"><Landmark className="h-4 w-4" aria-hidden />Bank accounts</Link></Button>
        <Button asChild variant="soft" block><Link href="/advertiser/wallet/withdrawals"><ArrowDownToLine className="h-4 w-4" aria-hidden />Withdraw</Link></Button>
      </div>

      <Button asChild variant="soft" block><Link href="/advertiser/wallet/deposits"><Receipt className="h-4 w-4" aria-hidden />Deposit history</Link></Button>

      <section>
        <SectionHeading title="Transactions" />
        <TransactionList emptyTitle="No transactions yet" emptyMessage="Deposits, campaign payments and refunds will be listed here." />
      </section>
    </div>
  );
}
