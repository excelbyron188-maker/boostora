/**
 * Pure helpers for charts (Stage 35). Nothing here fetches data or decides what a number means:
 * values come from the API; these functions only arrange, label and scale them.
 */
import { statusLabel } from "./status";

export const DAY_MS = 86_400_000;

export type ChartTone = "green" | "deep" | "lime" | "warning" | "error" | "muted";
export type DayBar = { key: string; label: string; parts: number[] };

/** UTC day key "YYYY-MM-DD". */
export const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
/** "13 Dec" for a "YYYY-MM-DD" key, always in UTC so it matches the server's daily buckets. */
export function shortDay(key: string): string {
  const d = new Date(`${key.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? key : dayFmt.format(d);
}

/** Every UTC day from the day of `sinceIso` to the day of `nowMs`, inclusive. Empty if `sinceIso` is not a date. */
export function daysBetween(sinceIso: string, nowMs: number): string[] {
  const s = Date.parse(sinceIso);
  if (Number.isNaN(s) || !Number.isFinite(nowMs)) return [];
  const start = Date.parse(`${dayKey(s)}T00:00:00.000Z`), end = Date.parse(`${dayKey(nowMs)}T00:00:00.000Z`);
  if (end < start) return [];
  const out: string[] = [];
  for (let t = start; t <= end && out.length < 400; t += DAY_MS) out.push(dayKey(t));
  return out;
}

/**
 * Turns API rows like { day, <groupField>, count } into one bar per day with one part per group.
 * Days with no rows get zeros. Rows for days outside `days` and groups outside `groups` are left out.
 */
export function stackByDay(rows: ReadonlyArray<Record<string, unknown>>, groupField: string, groups: readonly string[], days: readonly string[]): DayBar[] {
  const idx = new Map(days.map((d, i) => [d, i]));
  const bars: DayBar[] = days.map(d => ({ key: d, label: shortDay(d), parts: groups.map(() => 0) }));
  for (const r of rows) {
    const i = idx.get(String(r.day ?? "").slice(0, 10));
    const g = groups.indexOf(String(r[groupField]));
    const n = Number(r.count);
    if (i === undefined || g < 0 || !Number.isFinite(n) || n < 0) continue;
    bars[i].parts[g] += n;
  }
  return bars;
}

/** Bars for a single-series API result already shaped as [{ day, count, kobo }]. `pick` chooses the value. */
export function singleSeries(points: ReadonlyArray<{ day: string; count: number; kobo?: number }>, pick: "count" | "kobo"): DayBar[] {
  return points.map(p => ({ key: p.day, label: shortDay(p.day), parts: [Math.max(0, Number(pick === "kobo" ? p.kobo : p.count) || 0)] }));
}

export const barTotal = (b: DayBar) => b.parts.reduce((a, n) => a + n, 0);
export const seriesTotal = (bars: readonly DayBar[]) => bars.reduce((a, b) => a + barTotal(b), 0);
export const hasData = (bars: readonly DayBar[]) => seriesTotal(bars) > 0;

/** A round axis maximum at or above `max` (1, 2, 5, 10, 20, 50 ...). The axis always starts at zero. */
export function niceMax(max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}
export const axisTicks = (top: number): number[] => [0, top / 2, top];

/** Indexes of the x labels to print so they do not overlap: first, last and a few between. */
export function labelIndexes(n: number, maxLabels = 5): number[] {
  if (n <= 0) return [];
  if (n <= maxLabels) return Array.from({ length: n }, (_, i) => i);
  const step = (n - 1) / (maxLabels - 1);
  return Array.from(new Set(Array.from({ length: maxLabels }, (_, i) => Math.round(i * step))));
}

/** Short money for axis labels: ₦950, ₦1.2k, ₦3.5m. Input is kobo. Display only. */
export function compactNaira(kobo: number): string {
  const n = Math.round(kobo) / 100;
  const trim = (v: number) => String(Math.round(v * 10) / 10);
  if (n >= 1_000_000) return `₦${trim(n / 1_000_000)}m`;
  if (n >= 1_000) return `₦${trim(n / 1_000)}k`;
  return `₦${trim(n)}`;
}
export const compactCount = (n: number) => (n >= 1_000_000 ? `${Math.round(n / 100_000) / 10}m` : n >= 1_000 ? `${Math.round(n / 100) / 10}k` : String(Math.round(n * 10) / 10));

/** Whole-number percentages that add up to 100 (largest remainder). All zeros stay zero. */
export function percentages(values: readonly number[]): number[] {
  const clean = values.map(v => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = clean.reduce((a, n) => a + n, 0);
  if (total <= 0) return clean.map(() => 0);
  const raw = clean.map(v => (v / total) * 100), base = raw.map(Math.floor);
  let left = 100 - base.reduce((a, n) => a + n, 0);
  raw.map((r, i) => ({ i, f: r - base[i] })).sort((a, b) => b.f - a.f || a.i - b.i).forEach(({ i }) => { if (left > 0 && clean[i] > 0) { base[i] += 1; left -= 1; } });
  return base;
}

/** Plain-language summary of a bar chart for screen readers. */
export function describeBars(title: string, bars: readonly DayBar[], seriesNames: readonly string[], fmt: (n: number) => string): string {
  if (!hasData(bars)) return `${title}. No activity in this period.`;
  const totals = seriesNames.map((name, i) => `${name} ${fmt(bars.reduce((a, b) => a + (b.parts[i] ?? 0), 0))}`).join(", ");
  let peak = bars[0];
  for (const b of bars) if (barTotal(b) > barTotal(peak)) peak = b;
  return `${title}. ${bars.length} days, ${bars[0].label} to ${bars[bars.length - 1].label}. Totals: ${totals}. Busiest day ${peak.label}, ${fmt(barTotal(peak))}.`;
}

/** Chart colour for a backend status. Statuses without a chosen colour are grey. Colour is never the only cue: charts also print labels. */
const STATUS_TONES: Record<string, ChartTone> = {
  APPROVED: "green", COMPLETED: "lime", ACTIVE: "green", AVAILABLE: "green", VERIFIED: "green", PAID: "green",
  PENDING: "warning", PENDING_APPROVAL: "warning", OPEN: "warning", IN_PROGRESS: "warning",
  REJECTED: "error", FINAL_REJECTED: "error", FAILED: "error",
  PAUSED: "deep", PROCESSING: "deep",
};
export const chartToneFor = (status: string): ChartTone => STATUS_TONES[status] ?? "muted";

export type DistItem = { key: string; label: string; value: number; tone: ChartTone };
/** Non-zero counts in the given order (unknown statuses are appended), ready for a distribution bar. */
export function distributionItems(counts: Partial<Record<string, number>> | undefined, order: readonly string[], labels?: Record<string, string>): DistItem[] {
  const c = counts ?? {};
  const keys = [...order, ...Object.keys(c).filter(k => !order.includes(k)).sort()];
  return keys.map(k => ({ key: k, label: labels?.[k] ?? statusLabel(k), value: Number(c[k]) || 0, tone: chartToneFor(k) })).filter(i => i.value > 0);
}
