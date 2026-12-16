/**
 * Notification presentation helpers (Stage 32). Pure functions: no network, no React.
 * They only organise what the existing notification API already returns.
 */

export type GroupKey = "today" | "yesterday" | "earlier";
export const GROUP_LABELS: Record<GroupKey, string> = { today: "Today", yesterday: "Yesterday", earlier: "Earlier" };

const startOfLocalDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Which group a timestamp belongs to, by the viewer's local calendar day. Unreadable dates go to "earlier"; future dates (clock skew) count as today. */
export function groupKeyFor(iso: string, now: Date = new Date()): GroupKey {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "earlier";
  const today = startOfLocalDay(now);
  const day = startOfLocalDay(t);
  if (day >= today) return "today";
  const yesterday = startOfLocalDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  return day === yesterday ? "yesterday" : "earlier";
}

/** Groups in Today → Yesterday → Earlier order, keeping the given order inside each group and dropping empty groups. */
export function groupNotifications<T extends { createdAt: string }>(items: T[], now: Date = new Date()): { key: GroupKey; label: string; items: T[] }[] {
  const buckets: Record<GroupKey, T[]> = { today: [], yesterday: [], earlier: [] };
  for (const it of items) buckets[groupKeyFor(it.createdAt, now)].push(it);
  return (["today", "yesterday", "earlier"] as const).filter(k => buckets[k].length > 0).map(k => ({ key: k, label: GROUP_LABELS[k], items: buckets[k] }));
}

export type Area = "/earner" | "/advertiser";
export type Destination = { href: string; label: string };

/**
 * Where "open" leads for a notification. A notification stores only a title, message and category (no record id),
 * so the destination is the matching list or screen, never a specific task, campaign, withdrawal or ticket.
 * Returns null when the category has no matching screen in that area (nothing is linked rather than guessed).
 */
export function notificationDestination(category: string, area: Area): Destination | null {
  const c = category.toUpperCase();
  if (area === "/earner") {
    switch (c) {
      case "TASK": return { href: "/earner/tasks/history", label: "View task history" };
      case "WALLET": return { href: "/earner/wallet", label: "Open wallet" };
      case "WITHDRAWAL": return { href: "/earner/wallet/withdrawals", label: "View withdrawals" };
      case "REFERRAL": return { href: "/earner/referral", label: "Open referrals" };
      case "SUPPORT": return { href: "/earner/support", label: "Open support" };
      case "SECURITY": return { href: "/earner/security", label: "Review security" };
      case "ACCOUNT": return { href: "/earner/profile", label: "Open profile" };
      default: return null;
    }
  }
  switch (c) {
    case "CAMPAIGN": return { href: "/advertiser/campaigns", label: "View campaigns" };
    case "WALLET": case "DEPOSIT": return { href: "/advertiser/wallet", label: "Open wallet" };
    case "WITHDRAWAL": return { href: "/advertiser/wallet/withdrawals", label: "View withdrawals" };
    case "REFERRAL": return { href: "/advertiser/referral", label: "Open referrals" };
    case "SUPPORT": return { href: "/advertiser/support", label: "Open support" };
    case "SECURITY": return { href: "/advertiser/security", label: "Review security" };
    case "ACCOUNT": return { href: "/advertiser/profile", label: "Open profile" };
    default: return null;
  }
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The best link for a notification: the exact record when the notification names one that this role has a screen for,
 * otherwise the category screen from notificationDestination. Ids are checked before use, and only fixed paths are built.
 */
export function resolveDestination(n: { category: string; entityType?: string | null; entityId?: string | null }, area: Area): Destination | null {
  const id = n.entityId ?? "";
  if (SAFE_ID.test(id)) {
    if (n.entityType === "Campaign" && area === "/advertiser") return { href: `/advertiser/campaigns/${id}`, label: "Open campaign" };
    if (n.entityType === "SupportTicket") return { href: `${area}/support/tickets/${id}`, label: "Open ticket" };
  }
  return notificationDestination(n.category, area);
}
