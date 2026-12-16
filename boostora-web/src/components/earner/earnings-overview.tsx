"use client";
import * as React from "react";
import { BarChart } from "@/components/charts/bar-chart";
import { DistributionBar } from "@/components/charts/distribution-bar";
import { PeriodPicker, type Period } from "@/components/charts/period-picker";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { SectionHeading } from "@/components/app/section-heading";
import { compactNaira, distributionItems, singleSeries } from "@/lib/analytics";
import { getEarnerActivity, getTaskSummary } from "@/lib/earner-api";
import { formatNaira } from "@/lib/money";
import { useApi } from "@/lib/use-api";

const OUTCOME_ORDER = ["APPROVED", "PENDING", "REJECTED", "CANCELLED"];

/**
 * Earnings overview for the wallet screen. Every number comes from the API:
 * approved rewards per day (/api/tasks/me/activity) and submission outcomes (/api/tasks/me/summary).
 * It is a history of approved work, not the wallet: the balance card above stays the only balance, and pending rewards are never added in.
 */
export function EarningsOverview() {
  const [days, setDays] = React.useState<Period>(30);
  const activity = useApi(s => getEarnerActivity(days, s), [days]);
  const summary = useApi(s => getTaskSummary(s), []);
  return (
    <section aria-labelledby="earnings-overview">
      <div id="earnings-overview"><SectionHeading title="Earnings overview" /></div>
      <div className="space-y-4 rounded-card border border-border bg-card p-4 shadow-card">
        <PeriodPicker value={days} onChange={setDays} label="Earnings period" />
        <Loadable state={activity} skeleton={<ListSkeleton rows={2} height="h-[84px]" />}>{a => (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><p className="text-meta text-muted-foreground">Approved rewards, last {a.periodDays} days</p><p className="text-section font-bold tabular-nums">{formatNaira(a.totals.approvedRewardKobo)}</p></div>
              <div><p className="text-meta text-muted-foreground">Tasks approved</p><p className="text-section font-bold tabular-nums">{a.totals.approvedCount.toLocaleString("en-NG")}</p></div>
            </div>
            <BarChart title={`Approved rewards per day, last ${a.periodDays} days`} bars={singleSeries(a.approved, "kobo")} series={[{ name: "Approved rewards", tone: "green" }]}
              formatValue={compactNaira} formatExact={formatNaira} emptyText="No tasks were approved in this period." />
            <p className="text-meta text-muted-foreground">Rewards are counted on the day a reviewer approved the task (UTC days). Rewards still waiting for review are not included, and this is not your balance.</p>
          </div>
        )}</Loadable>
        <div className="border-t border-border pt-3">
          <h3 className="mb-2 text-title font-semibold">Your submissions, all time</h3>
          <Loadable state={summary} skeleton={<ListSkeleton rows={1} height="h-[72px]" />}>{t => (
            <DistributionBar title="Submissions by outcome" items={distributionItems(t.counts, OUTCOME_ORDER)} emptyText="You have not submitted any tasks yet." />
          )}</Loadable>
        </div>
      </div>
    </section>
  );
}
