import Link from "next/link";
import { StatusBadge } from "@/components/app/status-badge";
import { Card } from "@/components/ui/card";
import type { Campaign } from "@/lib/advertiser-api";
import { platformLabel, humanize } from "@/lib/format";
import { formatNaira } from "@/lib/money";

export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-brand-pale" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-full rounded-full bg-brand-link transition-[width]" style={{ width: `${percent}%` }} />
    </div>
  );
}

export function CampaignCard({ c }: { c: Campaign }) {
  return (
    <Link href={`/advertiser/campaigns/${c.id}`} className="block">
      <Card className="p-3.5 transition-colors hover:bg-subtle">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-title font-semibold">{c.title}</p>
            <p className="text-meta text-muted-foreground">{platformLabel(c.platform)} · {humanize(c.engagementType)}</p>
          </div>
          <StatusBadge status={c.status} />
        </div>
        <div className="mt-3"><ProgressBar percent={c.progressPercent} label={`${c.title} progress`} /></div>
        <div className="mt-1.5 flex items-center justify-between text-meta text-muted-foreground">
          <span>{c.completedCount.toLocaleString("en-NG")} of {c.quantity.toLocaleString("en-NG")} delivered · {c.progressPercent}%</span>
          <span className="font-semibold tabular-nums text-foreground">{formatNaira(c.budgetKobo, { hideKobo: true })}</span>
        </div>
      </Card>
    </Link>
  );
}
