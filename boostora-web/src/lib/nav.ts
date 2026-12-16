import { Home, ListChecks, Wallet, Users, UserRound, LayoutDashboard, Megaphone, PlusCircle, ClipboardCheck, Landmark, ArrowLeftRight, Settings, ScrollText, LifeBuoy, Mail, Bell, FileText, FileBarChart, Share2, BadgeCheck, ShieldAlert, Undo2, type LucideIcon } from "lucide-react";

export type NavItem = { label: string; href: string; icon: LucideIcon; emphasis?: boolean; /** show the unread-notification count on this item */ badge?: "unread"; /** other paths that belong under this item, so it stays highlighted there */ also?: string[] };

export const EARNER_NAV: NavItem[] = [
  { label: "Home", href: "/earner", icon: Home },
  { label: "Tasks", href: "/earner/tasks", icon: ListChecks },
  { label: "Wallet", href: "/earner/wallet", icon: Wallet },
  { label: "Referral", href: "/earner/referral", icon: Users },
  { label: "Profile", href: "/earner/profile", icon: UserRound, badge: "unread", also: ["/earner/wallet/bank-accounts", "/earner/wallet/withdrawals", "/earner/social-accounts", "/earner/security", "/earner/notifications", "/earner/support"] },
];

export const ADVERTISER_NAV: NavItem[] = [
  { label: "Overview", href: "/advertiser", icon: LayoutDashboard },
  { label: "Campaigns", href: "/advertiser/campaigns", icon: Megaphone },
  { label: "Create", href: "/advertiser/create", icon: PlusCircle, emphasis: true },
  { label: "Wallet", href: "/advertiser/wallet", icon: Wallet },
  { label: "Referral", href: "/advertiser/referral", icon: Users },
  { label: "Profile", href: "/advertiser/profile", icon: UserRound, badge: "unread", also: ["/advertiser/wallet/bank-accounts", "/advertiser/wallet/withdrawals", "/advertiser/orders", "/advertiser/refunds", "/advertiser/notifications", "/advertiser/support", "/advertiser/security", "/advertiser/api-access"] },
];

export const ADMIN_NAV: { group: string; items: NavItem[] }[] = [
  { group: "Overview", items: [{ label: "Overview", href: "/admin", icon: LayoutDashboard }] },
  { group: "People", items: [
    { label: "Users", href: "/admin/users", icon: Users },
    { label: "Advertisers", href: "/admin/advertisers", icon: Megaphone },
    { label: "Social accounts", href: "/admin/social-accounts", icon: BadgeCheck },
  ]},
  { group: "Work", items: [
    { label: "Task review", href: "/admin/review", icon: ClipboardCheck },
    { label: "Fraud flags", href: "/admin/review/flags", icon: ShieldAlert },
    { label: "Tasks", href: "/admin/tasks", icon: ListChecks },
    { label: "Campaigns", href: "/admin/campaigns", icon: Megaphone },
    { label: "Refund requests", href: "/admin/campaigns/refunds", icon: Undo2 },
  ]},
  { group: "Money", items: [
    { label: "Withdrawals", href: "/admin/withdrawals", icon: Landmark },
    { label: "Transactions", href: "/admin/transactions", icon: ArrowLeftRight },
    { label: "Reports", href: "/admin/reports", icon: FileBarChart },
    { label: "Referrals", href: "/admin/referrals", icon: Share2 },
  ]},
  { group: "Platform", items: [
    { label: "Support", href: "/admin/support", icon: LifeBuoy },
    { label: "Email delivery", href: "/admin/email", icon: Mail },
    { label: "Notifications", href: "/admin/notifications", icon: Bell },
    { label: "Content", href: "/admin/content", icon: FileText },
    { label: "Settings", href: "/admin/settings", icon: Settings },
    { label: "Audit logs", href: "/admin/audit-logs", icon: ScrollText },
  ]},
];
