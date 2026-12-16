import * as React from "react";
import { axisTicks, barTotal, compactCount, describeBars, hasData, labelIndexes, niceMax, type ChartTone, type DayBar } from "@/lib/analytics";
import { cn } from "@/lib/utils";

export const TONE_FILL: Record<ChartTone, string> = { green: "fill-brand-link", deep: "fill-brand-ink", lime: "fill-lime", warning: "fill-warning", error: "fill-error", muted: "fill-muted-foreground/50" };
export const TONE_BG: Record<ChartTone, string> = { green: "bg-brand-link", deep: "bg-brand-ink", lime: "bg-lime", warning: "bg-warning", error: "bg-error", muted: "bg-muted-foreground/50" };

export type BarSeries = { name: string; tone: ChartTone };

const W = 320, H = 150, L = 38, R = 6, T = 8, B = 22; // viewBox units; the SVG scales to its container width

/**
 * Daily bar chart in plain SVG (no chart library). The vertical axis always starts at zero.
 * Accessible: the figure has a text summary, and a hidden table lists every day's values. Series are named in a legend,
 * so colour is never the only cue. With no activity it says so instead of drawing an empty grid.
 */
export function BarChart({ title, bars, series, formatValue = compactCount, formatExact, emptyText = "No activity in this period.", className }: {
  title: string; bars: DayBar[]; series: BarSeries[]; formatValue?: (n: number) => string; formatExact?: (n: number) => string; emptyText?: string; className?: string;
}) {
  const exact = formatExact ?? formatValue;
  const summary = describeBars(title, bars, series.map(s => s.name), exact);
  if (!hasData(bars)) {
    return <p role="img" aria-label={summary} className={cn("rounded-card border border-dashed border-border bg-subtle px-4 py-8 text-center text-small text-muted-foreground", className)}>{emptyText}</p>;
  }
  const top = niceMax(Math.max(...bars.map(barTotal))), plotW = W - L - R, plotH = H - T - B, slot = plotW / bars.length, bw = Math.max(1.5, Math.min(24, slot * 0.68));
  const y = (v: number) => T + plotH - (v / top) * plotH;
  const labels = new Set(labelIndexes(bars.length));
  return (
    <figure className={cn("space-y-2", className)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="h-auto w-full">
        {axisTicks(top).map(t => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === 0 ? "stroke-border" : "stroke-border/60"} strokeDasharray={t === 0 ? undefined : "3 3"} />
            <text x={L - 5} y={y(t) + 3.5} textAnchor="end" className="fill-muted-foreground text-[9px]">{formatValue(t)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          let acc = 0; const x = L + slot * i + (slot - bw) / 2;
          return (
            <g key={b.key}>
              <title>{`${b.label}: ${series.map((s, k) => `${s.name} ${exact(b.parts[k] ?? 0)}`).join(", ")}`}</title>
              {b.parts.map((v, k) => {
                if (v <= 0) return null;
                const h = Math.max(1, (v / top) * plotH), yy = T + plotH - ((acc + v) / top) * plotH; acc += v;
                return <rect key={k} x={x} y={yy} width={bw} height={h} rx={bw > 5 ? 1.5 : 0} className={cn(TONE_FILL[series[k]?.tone ?? "muted"], series[k]?.tone === "lime" && "stroke-brand-ink/40")} strokeWidth={series[k]?.tone === "lime" ? 0.5 : undefined} />;
              })}
              {labels.has(i) && <text x={x + bw / 2} y={H - 6} textAnchor={i === 0 ? "start" : i === bars.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-[9px]">{b.label}</text>}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-small text-muted-foreground">
          {series.map(s => <span key={s.name} className="inline-flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-sm", TONE_BG[s.tone])} aria-hidden />{s.name}</span>)}
        </figcaption>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th scope="col">Day</th>{series.map(s => <th scope="col" key={s.name}>{s.name}</th>)}</tr></thead>
        <tbody>{bars.map(b => <tr key={b.key}><th scope="row">{b.label}</th>{series.map((s, k) => <td key={s.name}>{exact(b.parts[k] ?? 0)}</td>)}</tr>)}</tbody>
      </table>
    </figure>
  );
}
