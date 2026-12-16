"use client";
import Link from "next/link";
import { Megaphone, Plus, Receipt, Target, Wallet } from "lucide-react";
import { BalanceCard } from "@/components/app/balance-card";
import { SectionHeading } from "@/components/app/section-heading";
import { StatCard } from "@/components/app/stat-card";
import { CampaignCard } from "@/components/advertiser/campaign-card";
import { ListSkeleton } from "@/components/earner/loadable";
import { NotificationBell } from "@/components/earner/bell";
import { useSession } from "@/components/auth/session-provider";
import { GettingStarted } from "@/components/onboarding/getting-started";
import type { OnboardingStep } from "@/lib/onboarding";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { EngagementsOverview } from "@/components/advertiser/engagements-overview";
import { FundsBreakdown } from "@/components/advertiser/funds-breakdown";
import { QuickActions } from "@/components/advertiser/quick-actions";
import { RecentActivity } from "@/components/advertiser/recent-activity";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert } from "@/components/ui/alert";
import { getCampaignSummary, getCampaigns, getOrderHistory, getTransactionsByType } from "@/lib/advertiser-api";
import { buildAdvertiserActivity, statusBreakdown } from "@/lib/advertiser-dashboard";
import { greetingFor } from "@/lib/earner-dashboard";
import { useNow } from "@/lib/use-now";
import { getAnnouncements, getWalletSummary } from "@/lib/earner-api";
import { Announcements } from "@/components/app/announcements";
import { formatNaira } from "@/lib/money";
import { useApi } from "@/lib/use-api";

export default function AdvertiserOverview() {
  const { user } = useSession();
  const now = useNow(60_000);
  const wallet = useApi(s => getWalletSummary(s), []);
  const summary = useApi(s => getCampaignSummary(s), []);
  const news = useApi(s => getAnnouncements(s), []);
  const recent = useApi(s => getCampaigns({}, 1, s).then(d => d.items.slice(0, 4)), []);
  const w = wallet.data, s = summary.data;
  const active = (s?.campaignCounts.ACTIVE ?? 0) + (s?.campaignCounts.APPROVED ?? 0);
  const review = s?.campaignCounts.PENDING_APPROVAL ?? 0;
  const paused = s?.campaignCounts.PAUSED ?? 0;
  const events = useApi(sig => getOrderHistory(1, sig), []);
  const deposits = useApi(sig => getTransactionsByType("DEPOSIT", 1, sig), []);
  const activity = events.data && deposits.data ? buildAdvertiserActivity(events.data.items.slice(0, 10), deposits.data.items) : null;
  const steps: OnboardingStep[] = [
    { id: "fund", title: "Add funds to your wallet", hint: "Campaigns are paid from your ad wallet.", href: "/advertiser/wallet", done: w && s ? w.availableBalanceKobo > 0 || s.expenditure.fundedKobo > 0 : undefined },
    { id: "learn", title: "See how campaigns work", hint: "A short explanation of ordering and delivery.", href: "/how-it-works", markOnVisit: true },
    { id: "create", title: "Create your first campaign", hint: "Choose a platform, a quantity and your link.", href: "/advertiser/create", done: s ? s.totalCampaigns > 0 : undefined },
  ];

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="truncate text-page font-extrabold">{greetingFor(new Date(now).getHours(), user?.firstName)}</h1><p className="text-body text-muted-foreground">Here&apos;s what&apos;s happening with your campaigns and wallet.</p></div>
        <NotificationBell />
      </header>

      {w === null && wallet.loading ? <Skeleton className="h-[188px] w-full rounded-[24px]" />
        : w === null ? <ErrorState title="Could not load your wallet" message={wallet.error?.message} onRetry={wallet.reload} />
        : <BalanceCard label="Ad wallet balance" balanceKobo={w.availableBalanceKobo}
            secondary={[{ label: "Held for campaigns", kobo: s?.expenditure.heldKobo ?? 0 }, { label: "Total spent", kobo: s?.expenditure.netSpendKobo ?? 0 }]}
            actions={<Button asChild size="sm"><Link href="/advertiser/wallet"><Plus className="h-4 w-4" aria-hidden />Add funds</Link></Button>} />}

      <QuickActions />

      <Announcements items={news.data?.items} />

      <GettingStarted ready={!wallet.loading && !summary.loading} steps={steps} tour={[
        { href: "/advertiser/campaigns", title: "Campaigns", text: "All your campaigns, their status and delivery progress." },
        { href: "/advertiser/create", title: "Create", text: "Start a new campaign: pick the engagement, quantity and link." },
        { href: "/advertiser/wallet", title: "Wallet", text: "Your ad balance, deposits and transactions." },
        { href: "/advertiser/profile", title: "Profile", text: "Your account, orders, refunds, notifications, security and support." },
      ]} />

      {(review > 0 || paused > 0) && (
        <ul className="space-y-2">
          {review > 0 && <li><Alert tone="info">{review} campaign{review === 1 ? " is" : "s are"} waiting for approval. The money for {review === 1 ? "it is" : "them is"} held until the review ends. <Link href="/advertiser/campaigns" className="font-semibold underline">View campaigns</Link></Alert></li>}
          {paused > 0 && <li><Alert tone="warning">{paused} campaign{paused === 1 ? " is" : "s are"} paused, so earners cannot start new tasks for {paused === 1 ? "it" : "them"}. <Link href="/advertiser/campaigns" className="font-semibold underline">Resume</Link></Alert></li>}
        </ul>
      )}

      {s && (
        <div className="grid grid-cols-2 gap-2.5">
          <StatCard label="Running" value={String(active)} hint={review > 0 ? `${review} in review` : "campaigns"} icon={Megaphone} />
          <StatCard label="Delivered" value={s.totalCompleted.toLocaleString("en-NG")} hint={`of ${s.totalQuantity.toLocaleString("en-NG")} ordered`} icon={Target} />
          <StatCard label="Net spend" value={formatNaira(s.expenditure.netSpendKobo, { hideKobo: true })} icon={Wallet} />
          <StatCard label="Refund requests" value={String(s.pendingRefundRequests)} hint="waiting for review" icon={Receipt} />
        </div>
      )}

      {s && statusBreakdown(s.campaignCounts).length > 0 && (
        <section aria-label="Campaigns by status">
          <SectionHeading title="Campaigns by status" />
          <ul className="flex flex-wrap gap-2">
            {statusBreakdown(s.campaignCounts).map(b => <li key={b.status} className="flex items-center gap-1.5 rounded-full border border-border bg-card py-1 pl-1 pr-3"><StatusBadge status={b.status} /><span className="text-small font-bold tabular-nums">{b.count}</span></li>)}
          </ul>
        </section>
      )}

      {w && s && <FundsBreakdown availableKobo={w.availableBalanceKobo} e={s.expenditure} />}

      {s && s.totalCampaigns > 0 && <EngagementsOverview completed={s.totalCompleted} quantity={s.totalQuantity} />}

      <section>
        <SectionHeading title="Recent campaigns" href="/advertiser/campaigns" />
        {recent.data === null && recent.loading ? <ListSkeleton rows={3} height="h-[104px]" />
          : recent.data === null ? <ErrorState message={recent.error?.message} onRetry={recent.reload} />
          : recent.data.length === 0 ? <EmptyState icon={Megaphone} title="No campaigns yet" message="Create your first campaign to start getting real engagement." action={<Button asChild size="sm"><Link href="/advertiser/create"><Plus className="h-4 w-4" aria-hidden />Create campaign</Link></Button>} />
          : <ul className="space-y-2.5">{recent.data.map(c => <li key={c.id}><CampaignCard c={c} /></li>)}</ul>}
      </section>

      <section>
        <SectionHeading title="Recent activity" href="/advertiser/orders" linkLabel="Orders" />
        <RecentActivity items={activity} loading={events.loading || deposits.loading} error={(events.error ?? deposits.error)?.message} onRetry={() => { events.reload(); deposits.reload(); }} now={now} />
      </section>
    </div>
  );
}
