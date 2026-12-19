"use client";
import Link from "next/link";
import * as React from "react";
import { ArrowRight, ClipboardCheck, Landmark, LifeBuoy, Megaphone, ShieldAlert, Undo2, BadgeCheck } from "lucide-react";
import { StatCard } from "@/components/app/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Loadable, ListSkeleton } from "@/components/earner/loadable";
import { Chips, Section, TableWrap } from "@/components/admin/kit";
import { getAnalytics, getBudgetSummary, getFinancialSummary, getOverview, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatNaira } from "@/lib/money";
import { humanize, platformLabel, txLabel } from "@/lib/format";
import { StatusBadge } from "@/components/app/status-badge";
import { BarChart } from "@/components/charts/bar-chart";
import { DistributionBar } from "@/components/charts/distribution-bar";
import { daysBetween, distributionItems, stackByDay } from "@/lib/analytics";

function Queue({ href, icon: Icon, label, count }: { href: string; icon: React.ComponentType<{ className?: string }>; label: string; count: number }) {
  return (
    <Link href={href} className="group block">
      <Card className={`flex items-center gap-3 p-3.5 transition-colors group-hover:bg-subtle ${count > 0 ? "border-warning/40" : ""}`}>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${count > 0 ? "bg-warning/15 text-warning" : "bg-brand-pale text-brand-link"}`}><Icon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1"><p className="text-[22px] font-bold leading-6 tabular-nums">{count.toLocaleString("en-NG")}</p><p className="truncate text-small text-muted-foreground">{label}</p></div>
        <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      </Card>
    </Link>
  );
}

export default function AdminOverview() {
  const [days, setDays] = React.useState("30");
  const overview = useApi<R>(s => getOverview(s));
  const money = useApi<R>(s => getFinancialSummary(s));
  const budget = useApi<R>(s => getBudgetSummary(s));
  const analytics = useApi<R>(s => getAnalytics(Number(days), s), [days]);

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader title="Overview" description="What needs attention across the platform." />

      <Section title="Waiting for you">
        <Loadable state={overview} skeleton={<ListSkeleton rows={2} height="h-[68px]" />}>{o => (
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <Queue href="/admin/review" icon={ClipboardCheck} label="Task submissions to review" count={o.pendingSubmissions} />
            <Queue href="/admin/campaigns?status=PENDING_APPROVAL" icon={Megaphone} label="Campaigns to approve" count={o.pendingCampaigns} />
            <Queue href="/admin/withdrawals" icon={Landmark} label="Withdrawals to approve" count={o.pendingWithdrawals} />
            <Queue href="/admin/campaigns/refunds" icon={Undo2} label="Refund requests" count={o.pendingRefundRequests} />
            <Queue href="/admin/review/flags" icon={ShieldAlert} label="Open fraud flags" count={o.openFraudFlags} />
            <Queue href="/admin/review?flagged=true" icon={ShieldAlert} label="Flagged submissions waiting" count={o.flaggedPendingSubmissions} />
            <Queue href="/admin/users?status=RESTRICTED" icon={ShieldAlert} label="Restricted earners" count={o.restrictedEarners} />
            <AnalyticsQueues analytics={analytics} />
          </div>
        )}</Loadable>
      </Section>

      <Section title="Platform">
        <Loadable state={overview} skeleton={<ListSkeleton rows={1} height="h-[84px]" />}>{o => (
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Users" value={o.users.toLocaleString("en-NG")} />
            <StatCard label="Earners" value={o.earners.toLocaleString("en-NG")} />
            <StatCard label="Advertisers" value={o.advertisers.toLocaleString("en-NG")} />
            <Loadable state={budget} skeleton={<StatCard label="Held for live campaigns" value="…" />}>{b => <StatCard label="Held for live campaigns" value={formatNaira(b.heldForLiveCampaignsKobo)} hint="Advertiser money not yet spent" />}</Loadable>
          </div>
        )}</Loadable>
      </Section>

      <Section title="Money (all time)">
        <Loadable state={money} skeleton={<ListSkeleton rows={1} height="h-[84px]" />}>{m => (
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Confirmed deposits" value={formatNaira(m.confirmedDepositsKobo)} hint={`${m.confirmedDepositCount} deposits`} />
            <StatCard label="Withdrawals in progress" value={formatNaira(m.activeWithdrawalReserveKobo)} hint={`${m.activeWithdrawalCount} requests (pending, approved, processing)`} />
            <StatCard label="Earner rewards credited" value={formatNaira(m.earnerRewardsKobo)} />
            <StatCard label="Campaign payments" value={formatNaira(m.campaignDebitsKobo)} />
          </div>
        )}</Loadable>
        <Loadable state={analytics} skeleton={null}>{a => (
          <p className="mt-2 text-small text-muted-foreground">Platform revenue (operating figure): <strong className="text-foreground">{formatNaira(a.money.allTime.platformRevenueKobo)}</strong>. {a.money.allTime.revenueNote}</p>
        )}</Loadable>
      </Section>

      <Section title="Activity" actions={<Chips value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />}>
        <Loadable state={analytics}>{a => (
          <div className="min-w-0 space-y-4">
            <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
              <StatCard label="New users" value={a.users.newInPeriod.toLocaleString("en-NG")} hint={`Last ${a.periodDays} days`} />
              <StatCard label="Tasks available" value={String(a.tasks.byStatus.AVAILABLE ?? 0)} />
              <StatCard label="Active campaigns" value={String(a.campaigns.byStatus.ACTIVE ?? 0)} />
              <StatCard label="Paused campaigns" value={String(a.campaigns.byStatus.PAUSED ?? 0)} />
            </div>
            <Trends a={a} />
            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-title font-semibold">Money moved ({a.periodDays} days)</h3>
                <TableWrap><Table><THead><tr><TH>Type</TH><TH className="text-right">Count</TH><TH className="text-right">Amount</TH></tr></THead>
                  <TBody>{a.money.inPeriodByType.length === 0 ? <TR><TD colSpan={3} className="text-center text-muted-foreground">Nothing yet.</TD></TR> : a.money.inPeriodByType.map((r: R) => (
                    <TR key={r.type}><TD>{txLabel(r.type)}</TD><TD className="text-right tabular-nums">{r.count}</TD><TD className="text-right tabular-nums">{formatNaira(r.totalKobo)}</TD></TR>))}</TBody></Table></TableWrap>
              </div>
              <div>
                <h3 className="mb-2 text-title font-semibold">Withdrawals ({a.periodDays} days)</h3>
                <TableWrap><Table><THead><tr><TH>Status</TH><TH className="text-right">Count</TH><TH className="text-right">Amount</TH></tr></THead>
                  <TBody>{a.money.withdrawalsInPeriod.length === 0 ? <TR><TD colSpan={3} className="text-center text-muted-foreground">Nothing yet.</TD></TR> : a.money.withdrawalsInPeriod.map((r: R) => (
                    <TR key={r.status}><TD><StatusBadge status={r.status} /></TD><TD className="text-right tabular-nums">{r.count}</TD><TD className="text-right tabular-nums">{formatNaira(r.totalKobo)}</TD></TR>))}</TBody></Table></TableWrap>
              </div>
              <div className="lg:col-span-2">
                <h3 className="mb-2 text-title font-semibold">Approved work by platform ({a.periodDays} days)</h3>
                <TableWrap><Table><THead><tr><TH>Platform</TH><TH className="text-right">Approved</TH><TH className="text-right">Rewards</TH></tr></THead>
                  <TBody>{a.tasks.approvedByPlatform.length === 0 ? <TR><TD colSpan={3} className="text-center text-muted-foreground">No approved work in this period.</TD></TR> : a.tasks.approvedByPlatform.map((r: R) => (
                    <TR key={r.platform}><TD>{platformLabel(r.platform)}</TD><TD className="text-right tabular-nums">{r.approved}</TD><TD className="text-right tabular-nums">{formatNaira(r.rewardsKobo)}</TD></TR>))}</TBody></Table></TableWrap>
              </div>
            </div>
            <p className="text-meta text-muted-foreground">Daily figures are in UTC. Users by status: {Object.entries(a.users.byStatus).map(([k, v]) => `${humanize(k)} ${v}`).join(" · ")}.</p>
          </div>
        )}</Loadable>
      </Section>
    </div>
  );
}

function AnalyticsQueues({ analytics }: { analytics: ReturnType<typeof useApi<R>> }) {
  const q = analytics.data?.queues as R | undefined;
  return (<>
    <Queue href="/admin/support" icon={LifeBuoy} label="Open support tickets" count={q?.openSupportTickets ?? 0} />
    <Queue href="/admin/social-accounts" icon={BadgeCheck} label="Social accounts to verify" count={q?.pendingSocialAccounts ?? 0} />
  </>);
}

const SIGNUP_GROUPS = ["EARNER", "ADVERTISER"] as const;
const SUBMISSION_GROUPS = ["APPROVED", "PENDING", "REJECTED", "CANCELLED"] as const;
const CAMPAIGN_ORDER = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "ACTIVE", "PAUSED", "COMPLETED", "STOPPED", "REJECTED", "CANCELLED"];
const TASK_ORDER = ["AVAILABLE", "PAUSED", "COMPLETED", "ARCHIVED"];

/** Charts for the figures the analytics endpoint already returns. Nothing is calculated beyond arranging days and shares. Daily buckets are UTC. */
function Trends({ a }: { a: R }) {
  const days = React.useMemo(() => daysBetween(String(a.since), Date.now()), [a.since]);
  const signups = React.useMemo(() => stackByDay(a.users.signupsByDay ?? [], "accountType", SIGNUP_GROUPS, days), [a, days]);
  const subs = React.useMemo(() => stackByDay(a.tasks.submissionsByDay ?? [], "status", SUBMISSION_GROUPS, days), [a, days]);
  return (
    <div className="min-w-0 space-y-4">
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-title font-semibold">New sign-ups per day</h3>
          <BarChart title={`New sign-ups per day, last ${a.periodDays} days`} bars={signups} series={[{ name: "Earners", tone: "green" }, { name: "Advertisers", tone: "lime" }]} emptyText="Nobody signed up in this period." />
        </div>
        <div>
          <h3 className="mb-2 text-title font-semibold">Task submissions per day</h3>
          <BarChart title={`Task submissions per day, last ${a.periodDays} days`} bars={subs} series={[{ name: "Approved", tone: "green" }, { name: "Waiting", tone: "warning" }, { name: "Rejected", tone: "error" }, { name: "Cancelled", tone: "muted" }]} emptyText="No submissions in this period." />
        </div>
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div><h3 className="mb-2 text-title font-semibold">Campaigns by status</h3><DistributionBar title="Campaigns by status" unit="" items={distributionItems(a.campaigns.byStatus, CAMPAIGN_ORDER)} emptyText="No campaigns yet." /></div>
        <div><h3 className="mb-2 text-title font-semibold">Tasks by status</h3><DistributionBar title="Tasks by status" items={distributionItems(a.tasks.byStatus, TASK_ORDER)} emptyText="No tasks yet." /></div>
      </div>
      <p className="text-meta text-muted-foreground">Sign-ups are counted by the day an account was created. Submissions are counted by the day they were sent and split by their status now. The first day shown may be a part day.</p>
    </div>
  );
}
