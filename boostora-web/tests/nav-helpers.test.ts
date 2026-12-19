import { describe, expect, it } from "vitest";
import { activeAdminHref, adminBreadcrumbs, adminNavCounts, adminPendingTotal, badgeLabel, formatBadge, isBottomNavActive } from "../src/lib/nav-helpers";
import { ADMIN_NAV, ADVERTISER_NAV, EARNER_NAV } from "../src/lib/nav";

describe("formatBadge / badgeLabel", () => {
  it("shows nothing for zero, negative or non-numbers", () => {
    for (const v of [0, -3, NaN, Infinity, undefined, null, "5"]) expect(formatBadge(v)).toBeNull();
  });
  it("shows the number and caps at 99+", () => {
    expect(formatBadge(1)).toBe("1"); expect(formatBadge(99)).toBe("99"); expect(formatBadge(100)).toBe("99+"); expect(formatBadge(7.9)).toBe("7");
  });
  it("gives a spoken label so colour is never the only signal", () => {
    expect(badgeLabel(3, "unread notifications")).toBe("3 unread notifications");
    expect(badgeLabel(250, "waiting")).toBe("more than 99 waiting");
    expect(badgeLabel(0, "waiting")).toBe("");
  });
});

describe("bottom navigation", () => {
  it("keeps the configured destinations per role and no role shares another's destinations", () => {
    expect(EARNER_NAV).toHaveLength(5);
    expect(ADVERTISER_NAV).toHaveLength(6);
    expect(EARNER_NAV.every(i => i.href.startsWith("/earner"))).toBe(true);
    expect(ADVERTISER_NAV.every(i => i.href.startsWith("/advertiser"))).toBe(true);
  });
  it("only the Profile item carries the unread badge, and it owns the notifications route", () => {
    for (const nav of [EARNER_NAV, ADVERTISER_NAV]) {
      const badged = nav.filter(i => i.badge === "unread");
      expect(badged).toHaveLength(1);
      expect(badged[0].label).toBe("Profile");
      expect(badged[0].also).toContain(`${badged[0].href.replace("/profile", "")}/notifications`);
    }
  });
  it("the first item is active only on its own path; others on sub-paths and their 'also' paths", () => {
    const [home, tasks, , , profile] = EARNER_NAV;
    expect(isBottomNavActive(home, "/earner", "/earner")).toBe(true);
    expect(isBottomNavActive(home, "/earner", "/earner/tasks")).toBe(false);
    expect(isBottomNavActive(tasks, "/earner", "/earner/tasks/abc")).toBe(true);
    expect(isBottomNavActive(profile, "/earner", "/earner/notifications")).toBe(true);
    expect(isBottomNavActive(tasks, "/earner", "/earner/tasksomething")).toBe(false);
    expect(isBottomNavActive(tasks, "/earner", null)).toBe(false);
  });
});

describe("admin navigation", () => {
  const hrefs = ADMIN_NAV.flatMap(g => g.items.map(i => i.href));
  it("most specific route wins", () => {
    expect(activeAdminHref(hrefs, "/admin")).toBe("/admin");
    expect(activeAdminHref(hrefs, "/admin/review")).toBe("/admin/review");
    expect(activeAdminHref(hrefs, "/admin/review/flags")).toBe("/admin/review/flags");
    expect(activeAdminHref(hrefs, "/admin/review/abc")).toBe("/admin/review");
    expect(activeAdminHref(hrefs, "/admin/campaigns/refunds")).toBe("/admin/campaigns/refunds");
    expect(activeAdminHref(hrefs, "/admin/users/xyz")).toBe("/admin/users");
    expect(activeAdminHref(hrefs, "/elsewhere")).toBeUndefined();
  });
  it("keeps every admin route from the spec reachable from the sidebar", () => {
    for (const h of ["/admin/users", "/admin/advertisers", "/admin/tasks", "/admin/review", "/admin/review/flags", "/admin/campaigns", "/admin/campaigns/refunds", "/admin/withdrawals", "/admin/transactions", "/admin/referrals", "/admin/social-accounts", "/admin/support", "/admin/content", "/admin/settings", "/admin/audit-logs"]) expect(hrefs).toContain(h);
  });
  it("badges use only counts the overview endpoint returns, and only when above zero", () => {
    expect(adminNavCounts(null)).toEqual({});
    expect(adminNavCounts({ pendingSubmissions: 4, pendingCampaigns: 0, pendingWithdrawals: 2, pendingRefundRequests: 1, openFraudFlags: 3 })).toEqual({
      "/admin/review": 4, "/admin/withdrawals": 2, "/admin/campaigns/refunds": 1, "/admin/review/flags": 3,
    });
    for (const k of Object.keys(adminNavCounts({ pendingSubmissions: 1, pendingCampaigns: 1, pendingWithdrawals: 1, pendingRefundRequests: 1, openFraudFlags: 1 }))) expect(hrefs).toContain(k);
  });
  it("bell total is the four decision queues, not fraud flags", () => {
    expect(adminPendingTotal({ pendingSubmissions: 1, pendingCampaigns: 2, pendingWithdrawals: 3, pendingRefundRequests: 4, openFraudFlags: 50 })).toBe(10);
    expect(adminPendingTotal(undefined)).toBe(0);
  });
});

describe("adminBreadcrumbs", () => {
  it("is empty on top-level and unknown screens", () => {
    expect(adminBreadcrumbs("/admin")).toEqual([]);
    expect(adminBreadcrumbs("/admin/users")).toEqual([]);
    expect(adminBreadcrumbs("/admin/unknown/123")).toEqual([]);
    expect(adminBreadcrumbs("/earner/tasks/1")).toEqual([]);
    expect(adminBreadcrumbs(null)).toEqual([]);
  });
  it("builds Admin → Section → Details for detail screens", () => {
    expect(adminBreadcrumbs("/admin/users/abc")).toEqual([{ label: "Admin", href: "/admin" }, { label: "Users", href: "/admin/users" }, { label: "User details" }]);
    expect(adminBreadcrumbs("/admin/campaigns/abc").at(-1)).toEqual({ label: "Campaign details" });
    expect(adminBreadcrumbs("/admin/support/abc").at(-1)).toEqual({ label: "Ticket details" });
    expect(adminBreadcrumbs("/admin/review/abc").at(-1)).toEqual({ label: "Submission details" });
  });
  it("names the two sub-lists instead of calling them details", () => {
    expect(adminBreadcrumbs("/admin/review/flags")).toEqual([{ label: "Admin", href: "/admin" }, { label: "Task review", href: "/admin/review" }, { label: "Fraud flags" }]);
    expect(adminBreadcrumbs("/admin/campaigns/refunds").at(-1)).toEqual({ label: "Refund requests" });
  });
});
