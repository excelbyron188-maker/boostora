"use client";
import Link from "next/link";
import * as React from "react";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/app/status-badge";
import { Loadable } from "@/components/earner/loadable";
import { ProofImage } from "@/components/earner/proof-image";
import { useRun } from "@/components/admin/kit";
import { getTicket, getTicketAssignees, assignTicket, replyTicket, setTicketStatus, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { formatDateTime, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const state = useApi<R>(s => getTicket(id, s), [id]);
  const { busy, run } = useRun();
  const assignees = useApi<{ items: R[] }>(s => getTicketAssignees(s), []);
  const [text, setText] = React.useState("");
  return (
    <div className="space-y-4">
      <Link href="/admin/support" className="inline-flex items-center gap-1.5 text-small font-medium text-brand-link"><ArrowLeft className="h-4 w-4" />Support</Link>
      <Loadable state={state}>{t => (<>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-page font-bold">{t.subject}</h1><p className="text-body text-muted-foreground">{humanize(t.category)} · <Link className="text-brand-ink hover:underline" href={`/admin/users/${t.user?.id}`}>@{t.user?.username}</Link> ({humanize(t.user?.accountType ?? "")}) · {t.user?.email}</p><div className="mt-2"><StatusBadge status={t.status} /></div></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-small text-muted-foreground" htmlFor="assignee">Assigned to</label>
            <select id="assignee" value={t.assignedToId ?? ""} disabled={busy !== null || !assignees.data} onChange={e => run("assign", () => assignTicket(id, e.target.value || null), "Assignment updated", state.reload)} className="min-h-9 rounded-md border border-border bg-card px-2 text-small">
              <option value="">Unassigned</option>{assignees.data?.items.map(a => <option key={a.id} value={a.id}>@{a.username}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">{["IN_PROGRESS", "RESOLVED", "CLOSED"].filter(s => s !== t.status).map(s => <Button key={s} size="sm" variant="outline" disabled={busy !== null} onClick={() => run("s", () => setTicketStatus(id, s), `Ticket ${humanize(s).toLowerCase()}`, state.reload)}>Mark {humanize(s).toLowerCase()}</Button>)}</div>
        </div>
        {t.attachments?.length > 0 && (
          <section className="rounded-card border border-border bg-card p-3">
            <h2 className="mb-3 text-small font-semibold">Customer evidence</h2>
            <div className="space-y-3">
              {t.attachments.map((a: { key: string; mimeType: string; sizeBytes: number }) => (
                <div key={a.key} className="space-y-1">
                  <ProofImage fileKey={a.key} alt="Customer support evidence" />
                  <p className="text-meta text-muted-foreground">
                    {a.mimeType} · {Math.ceil(a.sizeBytes / 1024)} KB
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
        <ul className="space-y-2.5">{(t.messages as R[]).map(m => (
          <li key={m.id} className={cn("max-w-[85%] rounded-card border p-3.5", m.isStaff ? "ml-auto border-brand-green/30 bg-brand-pale" : "border-border bg-card")}>
            <p className="text-meta font-semibold text-muted-foreground">{m.isStaff ? "Support" : `@${t.user?.username}`} · {formatDateTime(m.createdAt)}</p><p className="mt-1 whitespace-pre-wrap text-body">{m.body}</p></li>))}</ul>
        {t.status === "CLOSED" ? <Alert tone="info">This ticket is closed. Re-open it by marking it in progress.</Alert> : (
          <div className="space-y-2"><label htmlFor="reply" className="block text-small font-medium">Reply</label><Textarea id="reply" rows={4} value={text} onChange={e => setText(e.target.value)} maxLength={4000} />
            <div className="flex justify-end"><Button loading={busy === "reply"} disabled={!text.trim()} onClick={async () => { if (await run("reply", () => replyTicket(id, text.trim()), "Reply sent", state.reload)) setText(""); }}>Send reply</Button></div></div>)}
      </>)}</Loadable>
    </div>
  );
}
