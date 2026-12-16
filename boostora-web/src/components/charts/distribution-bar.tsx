import { percentages, type DistItem } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { TONE_BG } from "./bar-chart";

/**
 * One horizontal bar split by share, plus a list that spells out every label, count and percentage.
 * The list is the real content; the coloured bar is decoration (aria-hidden), so nothing depends on colour.
 */
export function DistributionBar({ title, items, unit = "", emptyText = "Nothing to show yet.", className }: { title: string; items: DistItem[]; unit?: string; emptyText?: string; className?: string }) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (total <= 0) return <p className={cn("rounded-card border border-dashed border-border bg-subtle px-4 py-6 text-center text-small text-muted-foreground", className)}>{emptyText}</p>;
  const pct = percentages(items.map(i => i.value));
  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-subtle" aria-hidden>
        {items.map(i => <span key={i.key} className={cn("h-full", TONE_BG[i.tone])} style={{ width: `${(i.value / total) * 100}%` }} />)}
      </div>
      <ul aria-label={title} className="space-y-1.5">
        {items.map((i, k) => (
          <li key={i.key} className="flex items-center gap-2 text-small">
            <span className={cn("h-2.5 w-2.5 shrink-0 rounded-sm", TONE_BG[i.tone])} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{i.label}</span>
            <span className="font-semibold tabular-nums">{i.value.toLocaleString("en-NG")}{unit}</span>
            <span className="w-10 text-right tabular-nums text-muted-foreground">{pct[k]}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
