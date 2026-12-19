import { describe, expect, it } from "vitest";
import { groupKeyFor, groupNotifications, notificationDestination } from "../src/lib/notifications";

const now = new Date(2026, 11, 13, 15, 30); // 13 Dec 2026, 15:30 local
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m, d, h).toISOString();

describe("groupKeyFor", () => {
  it("splits by local calendar day, not by 24-hour windows", () => {
    expect(groupKeyFor(at(2026, 11, 13, 0), now)).toBe("today");
    expect(groupKeyFor(at(2026, 11, 12, 23), now)).toBe("yesterday");
    expect(groupKeyFor(at(2026, 11, 12, 1), now)).toBe("yesterday");
    expect(groupKeyFor(at(2026, 11, 11, 23), now)).toBe("earlier");
  });
  it("handles month boundaries, bad dates and clock skew", () => {
    expect(groupKeyFor(at(2026, 11, 31, 10), new Date(2027, 0, 1, 9))).toBe("yesterday");
    expect(groupKeyFor("not a date", now)).toBe("earlier");
    expect(groupKeyFor(at(2026, 11, 14, 9), now)).toBe("today");
  });
});

describe("groupNotifications", () => {
  const items = [
    { id: "a", createdAt: at(2026, 11, 13, 14) }, { id: "b", createdAt: at(2026, 11, 13, 9) },
    { id: "c", createdAt: at(2026, 11, 12, 20) }, { id: "d", createdAt: at(2026, 10, 1) },
  ];
  it("orders groups Today, Yesterday, Earlier and keeps item order", () => {
    const g = groupNotifications(items, now);
    expect(g.map(x => x.label)).toEqual(["Today", "Yesterday", "Earlier"]);
    expect(g[0].items.map(i => i.id)).toEqual(["a", "b"]);
  });
  it("drops empty groups and copes with an empty list", () => {
    expect(groupNotifications([items[3]], now).map(x => x.key)).toEqual(["earlier"]);
    expect(groupNotifications([], now)).toEqual([]);
  });
});

describe("notificationDestination", () => {
  it("only links to screens that exist for that role", () => {
    expect(notificationDestination("WITHDRAWAL", "/earner")?.href).toBe("/earner/wallet/withdrawals");
    expect(notificationDestination("WITHDRAWAL", "/advertiser")?.href).toBe("/advertiser/wallet/withdrawals");
    expect(notificationDestination("CAMPAIGN", "/advertiser")?.href).toBe("/advertiser/campaigns");
    expect(notificationDestination("CAMPAIGN", "/earner")).toBeNull();
    expect(notificationDestination("TASK", "/advertiser")).toBeNull();
    expect(notificationDestination("REFERRAL", "/advertiser")?.href).toBe("/advertiser/referral");
  });
  it("never links outside the person's own area and ignores unknown categories", () => {
    for (const area of ["/earner", "/advertiser"] as const)
      for (const c of ["TASK", "WALLET", "WITHDRAWAL", "REFERRAL", "SUPPORT", "SECURITY", "ACCOUNT", "CAMPAIGN", "DEPOSIT"]) {
        const d = notificationDestination(c, area);
        if (d) expect(d.href.startsWith(area + "/")).toBe(true);
      }
    expect(notificationDestination("SOMETHING_NEW", "/earner")).toBeNull();
    expect(notificationDestination("task", "/earner")?.href).toBe("/earner/tasks/history");
  });
});

import { resolveDestination } from "../src/lib/notifications";
describe("resolveDestination", () => {
  it("goes to the exact record when the notification names one this role can open", () => {
    expect(resolveDestination({ category: "CAMPAIGN", entityType: "Campaign", entityId: "cm1abc" }, "/advertiser")?.href).toBe("/advertiser/campaigns/cm1abc");
    expect(resolveDestination({ category: "SUPPORT", entityType: "SupportTicket", entityId: "t_9" }, "/earner")?.href).toBe("/earner/support/tickets/t_9");
    expect(resolveDestination({ category: "SUPPORT", entityType: "SupportTicket", entityId: "t_9" }, "/advertiser")?.href).toBe("/advertiser/support/tickets/t_9");
  });
  it("falls back to the category screen for old notifications, unknown types and a campaign shown to an earner", () => {
    expect(resolveDestination({ category: "SUPPORT", entityType: null, entityId: null }, "/earner")?.href).toBe("/earner/support");
    expect(resolveDestination({ category: "WALLET", entityType: "Mystery", entityId: "x1" }, "/earner")?.href).toBe("/earner/wallet");
    expect(resolveDestination({ category: "CAMPAIGN", entityType: "Campaign", entityId: "c1" }, "/earner")).toBeNull();
  });
  it("never builds a link from an unsafe id", () => {
    for (const bad of ["../admin", "a/b", "a?b=1", "<script>", "", " ", "x".repeat(65)])
      expect(resolveDestination({ category: "SUPPORT", entityType: "SupportTicket", entityId: bad }, "/earner")?.href).toBe("/earner/support");
  });
});
