"use client";
import * as React from "react";
import { useBase } from "@/lib/area";
import Link from "next/link";
import { Bell, CheckCheck, ChevronRight, Megaphone, ShieldAlert, Wallet, ListChecks, Users, LifeBuoy, type LucideIcon } from "lucide-react";
import { ListSkeleton } from "@/components/earner/loadable";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { getAnnouncements, getNotifications, markAllRead, markRead, type AppNotification } from "@/lib/earner-api";
import { timeAgo } from "@/lib/format";
import { errorMessage, useApi } from "@/lib/use-api";
import { usePaged } from "@/lib/use-paged";
import { groupNotifications, resolveDestination } from "@/lib/notifications";
import { useUnreadCount } from "@/components/layout/unread-provider";
import { cn } from "@/lib/utils";
import { NotificationPreferences } from "@/components/app/notification-preferences";

const ICONS: Record<string, LucideIcon> = { TASK: ListChecks, WITHDRAWAL: Wallet, WALLET: Wallet, DEPOSIT: Wallet, CAMPAIGN: Megaphone, REFERRAL: Users, SECURITY: ShieldAlert, SUPPORT: LifeBuoy };

export default function NotificationsPage() {
  const base = useBase();
  const { toast } = useToast();
  const shared = useUnreadCount();
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [unread, setUnread] = React.useState<number | null>(null);
  const news = useApi(s => getAnnouncements(s), []);
  const list = usePaged<AppNotification>(async (p, s) => { const d = await getNotifications(p, unreadOnly, s); setUnread(d.unreadCount); shared.setCount(d.unreadCount); return d; }, [unreadOnly]);
  const [busy, setBusy] = React.useState(false);

  async function open(n: AppNotification) {
    if (n.readAt) return;
    const when = new Date().toISOString();
    list.setItems(items => items.map(i => i.id === n.id ? { ...i, readAt: when } : i));
    setUnread(u => (u === null ? u : Math.max(0, u - 1)));
    try { await markRead(n.id); shared.refresh(); } catch { list.reload(); }
  }
  async function readAll() {
    setBusy(true);
    try { await markAllRead(); list.reload(); } catch (e) { toast({ kind: "error", title: "Could not mark as read", message: errorMessage(e) }); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <ScreenHeader title="Notifications" backHref={`${base}/profile`} action={unread ? <Button size="sm" variant="soft" loading={busy} onClick={readAll}><CheckCheck className="h-4 w-4" aria-hidden />Read all</Button> : undefined} />
      <NotificationPreferences />
      <div className="flex gap-2" role="tablist">
        {([[false, "All"], [true, `Unread${unread ? ` · ${unread}` : ""}`]] as const).map(([v, l]) => (
          <button key={String(v)} role="tab" aria-selected={unreadOnly === v} onClick={() => setUnreadOnly(v)} className={cn("rounded-full border px-4 py-1.5 text-small font-semibold", unreadOnly === v ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card hover:bg-subtle")}>{l}</button>
        ))}
      </div>

      {!unreadOnly && news.data && news.data.items.length > 0 && (
        <section aria-label="Announcements" className="space-y-2">
          {news.data.items.slice(0, 3).map(a => (
            <div key={a.id} className="flex gap-3 rounded-card bg-brand-pale p-3.5"><Megaphone className="mt-0.5 h-5 w-5 shrink-0 text-brand-link" aria-hidden /><div className="min-w-0"><p className="text-title font-semibold">{a.title}</p><p className="whitespace-pre-wrap text-small text-foreground/80">{a.body}</p></div></div>
          ))}
        </section>
      )}

      {list.loading ? <ListSkeleton rows={5} height="h-16" />
        : list.error && list.items.length === 0 ? <ErrorState message={list.error} onRetry={list.reload} />
        : list.items.length === 0 ? <EmptyState icon={Bell} title={unreadOnly ? "Nothing unread" : "No notifications yet"} message="Updates about your tasks, withdrawals and account will appear here." />
        : (
          <>
            <div className="space-y-5">
              {groupNotifications(list.items).map(group => (
                <section key={group.key} aria-labelledby={`notif-${group.key}`}>
                  <h2 id={`notif-${group.key}`} className="mb-2 px-1 text-small font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</h2>
                  <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
                    {group.items.map(n => {
                      const Icon = ICONS[n.category] ?? Bell;
                      const dest = resolveDestination(n, base);
                      const body = (
                        <>
                          <span className="flex items-center justify-between gap-2">
                            <span className={cn("text-body", !n.readAt ? "font-bold" : "font-semibold")}>{!n.readAt && <span className="sr-only">Unread: </span>}{n.title}</span>
                            <time dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString()} className="shrink-0 text-meta text-muted-foreground">{timeAgo(n.createdAt)}</time>
                          </span>
                          <span className="mt-0.5 block text-small text-muted-foreground">{n.message}</span>
                        </>
                      );
                      return (
                        <li key={n.id} className={cn("flex items-start gap-3 p-3.5", !n.readAt && "bg-brand-pale/60")}>
                          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-card text-brand-link ring-1 ring-border"><Icon className="h-4 w-4" aria-hidden /></span>
                          <div className="min-w-0 flex-1">
                            {n.readAt
                              ? <div>{body}</div>
                              : <button type="button" onClick={() => open(n)} className="block w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">{body}</button>}
                            {dest && (
                              <Link href={dest.href} onClick={() => open(n)} className="-mb-1 mt-1 inline-flex min-h-[36px] items-center gap-0.5 rounded text-small font-semibold text-brand-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">
                                {dest.label}<ChevronRight className="h-4 w-4" aria-hidden />
                              </Link>
                            )}
                          </div>
                          {!n.readAt && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand-link" aria-hidden />}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
            {list.hasMore && <Button variant="outline" block loading={list.moreLoading} onClick={list.more}>Show more</Button>}
            {list.error && <p role="alert" className="text-center text-small text-error">{list.error}</p>}
          </>
        )}
    </div>
  );
}
