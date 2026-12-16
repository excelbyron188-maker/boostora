/**
 * Pure navigation helpers (Stage 31). No network, no React, so they are easy to test.
 * Counts shown on badges always come from the server; nothing here invents or derives a count.
 */

/** "7", "99+", or null when there is nothing to show (zero, missing, negative or not a number). */
export function formatBadge(n: unknown): string | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
  const whole = Math.floor(n);
  return whole > 99 ? "99+" : String(whole);
}

/** Spoken form of a badge, so the count is never conveyed by colour alone. */
export function badgeLabel(n: unknown, noun: string): string {
  const b = formatBadge(n);
  return b ? `${b === "99+" ? "more than 99" : b} ${noun}` : "";
}

/** The admin item that is "current": the most specific matching route (so Fraud flags does not also light up Task review). */
export function activeAdminHref(hrefs: string[], pathname: string | null): string | undefined {
  const p = pathname ?? "";
  const matches = (h: string) => (h === "/admin" ? p === "/admin" : p === h || p.startsWith(h + "/"));
  return hrefs.filter(matches).sort((a, b) => b.length - a.length)[0];
}

/** Bottom-navigation active state: the first item matches only its exact path, the others match their path, sub-paths and `also` paths. */
export function isBottomNavActive(item: { href: string; also?: string[] }, rootHref: string, pathname: string | null): boolean {
  const p = pathname ?? "";
  if (item.href === rootHref) return p === rootHref;
  return [item.href, ...(item.also ?? [])].some(x => p === x || p.startsWith(`${x}/`));
}

export type AdminOverviewCounts = { pendingSubmissions?: number; pendingCampaigns?: number; pendingWithdrawals?: number; pendingRefundRequests?: number; openFraudFlags?: number };

/**
 * Which admin sidebar items get a count, taken only from fields the existing /overview endpoint already returns.
 * Support and social accounts are left out on purpose: /overview does not report them and no new endpoint was added.
 */
export function adminNavCounts(o: AdminOverviewCounts | null | undefined): Record<string, number> {
  if (!o) return {};
  const out: Record<string, number> = {};
  const put = (href: string, n: unknown) => { if (typeof n === "number" && Number.isFinite(n) && n > 0) out[href] = n; };
  put("/admin/review", o.pendingSubmissions);
  put("/admin/review/flags", o.openFraudFlags);
  put("/admin/campaigns", o.pendingCampaigns);
  put("/admin/campaigns/refunds", o.pendingRefundRequests);
  put("/admin/withdrawals", o.pendingWithdrawals);
  return out;
}

/** The header bell's total: things waiting for a decision (same four queues as before; fraud flags are informational and not added). */
export function adminPendingTotal(o: AdminOverviewCounts | null | undefined): number {
  if (!o) return 0;
  return (o.pendingSubmissions ?? 0) + (o.pendingCampaigns ?? 0) + (o.pendingWithdrawals ?? 0) + (o.pendingRefundRequests ?? 0);
}

export type Crumb = { label: string; href?: string };

const SECTION: Record<string, string> = {
  users: "Users", advertisers: "Advertisers", tasks: "Tasks", review: "Task review", campaigns: "Campaigns", withdrawals: "Withdrawals",
  transactions: "Transactions", referrals: "Referrals", "social-accounts": "Social accounts", support: "Support", content: "Content", settings: "Settings", "audit-logs": "Audit logs",
};
const SUBLIST: Record<string, Record<string, string>> = { review: { flags: "Fraud flags" }, campaigns: { refunds: "Refund requests" } };
const DETAIL: Record<string, string> = { users: "User details", campaigns: "Campaign details", support: "Ticket details", review: "Submission details" };

/**
 * Breadcrumbs for admin screens that are two or more levels deep (Admin → Users → User details).
 * Top-level screens return [] (the page title and the sidebar already say where you are); unknown routes also return [].
 */
export function adminBreadcrumbs(pathname: string | null): Crumb[] {
  const parts = (pathname ?? "").split("?")[0].split("/").filter(Boolean);
  if (parts[0] !== "admin" || parts.length < 3) return [];
  const section = parts[1];
  const sectionLabel = SECTION[section];
  if (!sectionLabel) return [];
  const leaf = SUBLIST[section]?.[parts[2]] ?? DETAIL[section] ?? "Details";
  return [{ label: "Admin", href: "/admin" }, { label: sectionLabel, href: `/admin/${section}` }, { label: leaf }];
}
