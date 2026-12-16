"use client";
import * as React from "react";
import { BarChart } from "@/components/charts/bar-chart";
import { PeriodPicker, type Period } from "@/components/charts/period-picker";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { SectionHeading } from "@/components/app/section-heading";
import { singleSeries } from "@/lib/analytics";
import { getEngagementActivity } from "@/lib/advertiser-api";
import { useApi } from "@/lib/use-api";

/**
 * Engagements delivered over time, from /api/campaigns/activity (approved submissions on the advertiser's own campaigns, UTC days).
 * It shows counts only. Boostora does not measure impressions, clicks or conversions, so none are shown, and no money is charted here:
 * amounts stay in "Where your money is".
 */
export function EngagementsOverview({ completed, quantity }: { completed?: number; quantity?: number }) {
  const [days, setDays] = React.useState<Period>(30);
  const activity = useApi(s => getEngagementActivity(days, s), [days]);
  return (
    <section aria-labelledby="engagements-overview">
      <div id="engagements-overview"><SectionHeading title="Engagements delivered" /></div>
      <div className="space-y-4 rounded-card border border-border bg-card p-4 shadow-card">
        <PeriodPicker value={days} onChange={setDays} label="Engagements period" />
        <Loadable state={activity} skeleton={<ListSkeleton rows={2} height="h-[84px]" />}>{a => (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><p className="text-meta text-muted-foreground">Approved, last {a.periodDays} days</p><p className="text-section font-bold tabular-nums">{a.totals.engagements.toLocaleString("en-NG")}</p></div>
              {completed !== undefined && quantity !== undefined && quantity > 0 && (
                <div><p className="text-meta text-muted-foreground">All campaigns, all time</p><p className="text-section font-bold tabular-nums">{completed.toLocaleString("en-NG")} <span className="text-small font-medium text-muted-foreground">of {quantity.toLocaleString("en-NG")}</span></p></div>
              )}
            </div>
            <BarChart title={`Approved engagements per day, last ${a.periodDays} days`} bars={singleSeries(a.engagements, "count")} series={[{ name: "Approved engagements", tone: "green" }]} emptyText="No engagements were approved in this period." />
            <p className="text-meta text-muted-foreground">Counted on the day a reviewer approved each engagement (UTC days). Boostora does not measure impressions or clicks.</p>
          </div>
        )}</Loadable>
      </div>
    </section>
  );
}
