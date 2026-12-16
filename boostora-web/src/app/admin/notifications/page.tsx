"use client";
import * as React from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { formatDateTime } from "@/lib/format";
import { useRun } from "@/components/admin/kit";

type N = { id: string; title: string; message: string; category: string; readAt: string | null; createdAt: string };
export default function AdminNotificationsPage() {
  const state = useApi<{items:N[];unreadCount:number}>(s => api<{items:N[];unreadCount:number}>("/api/notifications", { query: { limit: 50 }, signal: s }), []);
  const { run, busy } = useRun();
  return <div className="space-y-4"><PageHeader title="Admin notifications" description="Support and platform events for the administrator team." />
    {state.data?.unreadCount ? <div className="flex justify-end"><Button size="sm" variant="outline" loading={busy === "all"} onClick={() => run("all", () => api("/api/notifications/read-all", { method: "POST" }), "All marked as read", state.reload)}>Mark all read</Button></div> : null}
    {state.loading && !state.data ? <Skeleton className="h-48 w-full rounded-card" /> : state.error && !state.data ? <ErrorState message={state.error.message} onRetry={state.reload} /> : !state.data?.items.length ? <EmptyState title="No admin notifications" message="New support tickets and public contact requests will appear here." /> : <ul className="divide-y divide-border rounded-card border border-border bg-card">{state.data.items.map(n => <li key={n.id} className={`p-4 ${n.readAt ? "" : "bg-brand-pale/50"}`}><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{n.title}</p><p className="mt-1 text-small text-muted-foreground">{n.message}</p><p className="mt-2 text-meta text-muted-foreground">{n.category} · {formatDateTime(n.createdAt)}</p></div>{!n.readAt && <Button size="sm" variant="ghost" loading={busy === n.id} onClick={() => run(n.id, () => api(`/api/notifications/${n.id}/read`, { method: "PATCH" }), "Marked as read", state.reload)}>Read</Button>}</div></li>)}</ul>}
  </div>;
}
