import { describe, expect, it } from "vitest";
import { buildDaySeries, sumSeries, utcDayKey, windowStart } from "../src/lib/activity-series";

const NOW = new Date("2026-12-13T15:30:00.000Z");

describe("windowStart", () => {
  it("starts at midnight UTC, days-1 days before today", () => {
    expect(windowStart(1, NOW).toISOString()).toBe("2026-12-13T00:00:00.000Z");
    expect(windowStart(7, NOW).toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });
});

describe("buildDaySeries", () => {
  it("returns one zero-filled point per day, oldest first, ending today", () => {
    const s = buildDaySeries([], 7, NOW);
    expect(s).toHaveLength(7);
    expect(s[0].day).toBe("2026-12-07");
    expect(s[6].day).toBe("2026-12-13");
    expect(s.every(p => p.count === 0 && p.kobo === 0)).toBe(true);
  });
  it("places rows on their UTC day (Date or string) and adds duplicates", () => {
    const s = buildDaySeries([
      { day: new Date("2026-12-10T00:00:00.000Z"), count: 2, kobo: 500 },
      { day: "2026-12-10", count: 1, kobo: 250 },
      { day: new Date("2026-12-13T00:00:00.000Z"), count: 4, kobo: 1000 },
    ], 7, NOW);
    expect(s.find(p => p.day === "2026-12-10")).toEqual({ day: "2026-12-10", count: 3, kobo: 750 });
    expect(s[6]).toEqual({ day: "2026-12-13", count: 4, kobo: 1000 });
  });
  it("ignores rows outside the window and treats missing kobo as zero", () => {
    const s = buildDaySeries([{ day: "2026-11-01", count: 9, kobo: 9 }, { day: "2026-12-14", count: 9 }, { day: "2026-12-08", count: 1 }], 7, NOW);
    expect(sumSeries(s)).toEqual({ count: 1, kobo: 0 });
  });
  it("handles a month boundary and a year boundary", () => {
    const s = buildDaySeries([], 3, new Date("2027-01-01T00:10:00.000Z"));
    expect(s.map(p => p.day)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(utcDayKey(new Date("2026-12-31T23:59:59.999Z"))).toBe("2026-12-31");
  });
});
