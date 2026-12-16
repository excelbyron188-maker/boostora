import { describe, expect, it } from "vitest";
import { axisTicks, barTotal, chartToneFor, compactNaira, daysBetween, describeBars, distributionItems, hasData, labelIndexes, niceMax, percentages, shortDay, singleSeries, stackByDay } from "../src/lib/analytics";

describe("days", () => {
  it("formats a day key in UTC", () => { expect(shortDay("2026-12-13")).toBe("13 Dec"); expect(shortDay("2026-12-13T23:59:00.000Z")).toBe("13 Dec"); expect(shortDay("nonsense")).toBe("nonsense"); });
  it("lists each UTC day between the window start and now", () => {
    expect(daysBetween("2026-12-10T08:00:00.000Z", Date.parse("2026-12-13T01:00:00.000Z"))).toEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(daysBetween("bad", Date.now())).toEqual([]);
    expect(daysBetween("2026-12-14T00:00:00.000Z", Date.parse("2026-12-13T00:00:00.000Z"))).toEqual([]);
  });
});

describe("stackByDay", () => {
  const days = ["2026-12-11", "2026-12-12", "2026-12-13"];
  it("fills missing days with zeros and keeps groups apart", () => {
    const bars = stackByDay([{ day: "2026-12-12T00:00:00.000Z", accountType: "EARNER", count: 3 }, { day: "2026-12-12T00:00:00.000Z", accountType: "ADVERTISER", count: 1 }, { day: "2026-12-13T00:00:00.000Z", accountType: "EARNER", count: 2 }], "accountType", ["EARNER", "ADVERTISER"], days);
    expect(bars.map(b => b.parts)).toEqual([[0, 0], [3, 1], [2, 0]]);
    expect(bars.map(barTotal)).toEqual([0, 4, 2]);
  });
  it("ignores unknown groups, days outside the range and bad counts", () => {
    const bars = stackByDay([{ day: "2026-01-01", accountType: "EARNER", count: 5 }, { day: "2026-12-11", accountType: "ADMIN", count: 5 }, { day: "2026-12-11", accountType: "EARNER", count: -1 }, { day: "2026-12-11", accountType: "EARNER", count: "x" }], "accountType", ["EARNER"], days);
    expect(hasData(bars)).toBe(false);
  });
});

describe("singleSeries", () => {
  it("picks count or kobo and never goes negative", () => {
    const pts = [{ day: "2026-12-12", count: 2, kobo: 5000 }, { day: "2026-12-13", count: 0, kobo: -1 }];
    expect(singleSeries(pts, "count").map(b => b.parts[0])).toEqual([2, 0]);
    expect(singleSeries(pts, "kobo").map(b => b.parts[0])).toEqual([5000, 0]);
  });
});

describe("axis", () => {
  it("rounds the top up to a tidy number and always starts at zero", () => {
    expect(niceMax(0)).toBe(1); expect(niceMax(3)).toBe(5); expect(niceMax(7)).toBe(10); expect(niceMax(11)).toBe(20); expect(niceMax(120)).toBe(200); expect(niceMax(0.4)).toBe(0.5);
    expect(axisTicks(10)).toEqual([0, 5, 10]);
  });
  it("picks a few non-overlapping labels including the first and last", () => {
    expect(labelIndexes(3)).toEqual([0, 1, 2]);
    const idx = labelIndexes(30); expect(idx[0]).toBe(0); expect(idx[idx.length - 1]).toBe(29); expect(idx.length).toBeLessThanOrEqual(5);
    expect(labelIndexes(0)).toEqual([]);
  });
  it("writes short naira from kobo", () => { expect(compactNaira(0)).toBe("₦0"); expect(compactNaira(95000)).toBe("₦950"); expect(compactNaira(120000)).toBe("₦1.2k"); expect(compactNaira(350000000)).toBe("₦3.5m"); });
});

describe("percentages", () => {
  it("adds up to 100 and leaves zeros at zero", () => {
    expect(percentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentages([0, 5, 0])).toEqual([0, 100, 0]);
    expect(percentages([0, 0])).toEqual([0, 0]);
    expect(percentages([1, 2, 3, 4]).reduce((a, n) => a + n, 0)).toBe(100);
  });
});

describe("describeBars", () => {
  it("states the empty case plainly and otherwise totals and the busiest day", () => {
    const empty = singleSeries([{ day: "2026-12-12", count: 0 }], "count");
    expect(describeBars("Approved tasks", empty, ["Approved"], String)).toBe("Approved tasks. No activity in this period.");
    const bars = singleSeries([{ day: "2026-12-12", count: 1 }, { day: "2026-12-13", count: 4 }], "count");
    const text = describeBars("Approved tasks", bars, ["Approved"], String);
    expect(text).toContain("12 Dec to 13 Dec"); expect(text).toContain("Approved 5"); expect(text).toContain("Busiest day 13 Dec, 4");
  });
});

describe("distributionItems", () => {
  it("keeps the given order, drops zeros, appends unknown statuses and never invents counts", () => {
    const items = distributionItems({ ACTIVE: 2, DRAFT: 0, PAUSED: 1, WEIRD: 3 }, ["DRAFT", "ACTIVE", "PAUSED"]);
    expect(items.map(i => [i.key, i.value])).toEqual([["ACTIVE", 2], ["PAUSED", 1], ["WEIRD", 3]]);
    expect(distributionItems(undefined, ["ACTIVE"])).toEqual([]);
    expect(chartToneFor("REJECTED")).toBe("error"); expect(chartToneFor("SOMETHING")).toBe("muted");
  });
});
