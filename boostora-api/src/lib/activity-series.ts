/**
 * Pure helpers for day-by-day activity series (Stage 35). No database access here.
 * Days are UTC calendar days, matching the existing admin analytics buckets.
 */
export const DAY_MS = 86_400_000;

export type DayRow = { day: Date | string; count: number; kobo?: number };
export type DayPoint = { day: string; count: number; kobo: number };

/** "YYYY-MM-DD" of the UTC day a moment falls on. */
export const utcDayKey = (d: Date) => d.toISOString().slice(0, 10);

/** Midnight UTC of the first day in a window of `days` days that ends today (inclusive). */
export function windowStart(days: number, now: Date = new Date()): Date {
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(todayStart - (days - 1) * DAY_MS);
}

/**
 * One point per UTC day in the window, oldest first. Days with no activity are present with zeros,
 * so a chart never skips days. Rows outside the window are ignored; rows for the same day are added up.
 */
export function buildDaySeries(rows: DayRow[], days: number, now: Date = new Date()): DayPoint[] {
  const start = windowStart(days, now).getTime();
  const out: DayPoint[] = Array.from({ length: days }, (_, i) => ({ day: utcDayKey(new Date(start + i * DAY_MS)), count: 0, kobo: 0 }));
  const index = new Map(out.map((p, i) => [p.day, i]));
  for (const r of rows) {
    const key = typeof r.day === "string" ? r.day.slice(0, 10) : utcDayKey(r.day);
    const i = index.get(key);
    if (i === undefined) continue;
    out[i].count += r.count;
    out[i].kobo += r.kobo ?? 0;
  }
  return out;
}

export const sumSeries = (s: DayPoint[]) => s.reduce((t, p) => ({ count: t.count + p.count, kobo: t.kobo + p.kobo }), { count: 0, kobo: 0 });
