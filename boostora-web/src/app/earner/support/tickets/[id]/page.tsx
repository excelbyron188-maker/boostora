
"use client";
import * as React from "react";
import { useBase } from "@/lib/area";
import { useParams } from "next/navigation";
import { Send } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { closeTicket, getTicket, replyToTicket } from "@/lib/earner-api";
import { formatDateTime, humanize } from "@/lib/format";
import { errorMessage, useApi } from "@/lib/use-api";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function TicketPage() {
  const base = useBase();
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const state = useApi(s => getTicket(id, s), [id]);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [confirmClose, setConfirmClose] = React.useState(false);
  const [closing, setClosing] = React.useState(false);
  const t = state.data;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await replyToTicket(id, text.trim());
      setText("");
      state.reload();
    } catch (err) {
      toast({ kind: "error", title: "Could not send", message: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function doClose() {
    setClosing(true);
    try {
      await closeTicket(id);
      toast({ kind: "success", title: "Ticket closed" });
      setConfirmClose(false);
      state.reload();
    } catch (err) {
      toast({ kind: "error", title: "Could not close", message: errorMessage(err) });
      setConfirmClose(false);
    } finally {
      setClosing(false);
    }
  }

  if (!t && state.loading) {
    return (
      <div className="space-y-4">
        <ScreenHeader title="Ticket" backHref={`${base}/support`} />
        <Skeleton className="h-24 w-full rounded-card" />
        <Skeleton className="h-24 w-full rounded-card" />
      </div>
    );
  }

  if (!t) {
    const gone = state.error instanceof ApiError && state.error.status === 404;
    return (
      <div className="space-y-4">
        <ScreenHeader title="Ticket" backHref={`${base}/support`} />
        <ErrorState
          title={gone ? "Ticket not found" : "Could not load the ticket"}
          message={state.error?.message}
          onRetry={gone ? undefined : state.reload}
        />
      </div>
    );
  }

  const closed = t.status === "CLOSED";

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="Ticket"
        backHref={`${base}/support`}
        action={!closed ? (
          <Button size="sm" variant="outline" onClick={() => setConfirmClose(true)}>
            Close
          </Button>
        ) : undefined}
      />

      <div className="space-y-1">
        <h2 className="text-section font-bold leading-6">{t.subject}</h2>
        <div className="flex items-center gap-2 text-small text-muted-foreground">
          <StatusBadge status={t.status} />
          <span>{humanize(t.category)} · opened {formatDateTime(t.createdAt)}</span>
        </div>
      </div>

      {(t.attachments ?? []).length > 0 && (
        <section className="rounded-card border border-border bg-card p-3">
          <h3 className="mb-2 text-small font-semibold">Attachments</h3>
          <ul className="space-y-1">
            {(t.attachments ?? []).map((a: {
              key: string;
              mimeType: string;
              sizeBytes: number;
            }) => (
              <li key={a.key}>
                <a
                  className="text-small font-medium text-brand-link underline"
                  target="_blank"
                  rel="noreferrer"
                  href={`${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "")}/api/uploads/${a.key}`}
                >
                  Open evidence ({a.mimeType}, {Math.ceil(a.sizeBytes / 1024)} KB)
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ul className="space-y-2.5" aria-label="Messages">
        {t.messages.map(m => (
          <li
            key={m.id}
            className={cn(
              "max-w-[88%] rounded-2xl p-3.5",
              m.isStaff
                ? "mr-auto rounded-bl-md bg-brand-pale"
                : "ml-auto rounded-br-md bg-brand-deep text-white"
            )}
          >
            <p className={cn(
              "mb-0.5 text-meta font-semibold",
              m.isStaff ? "text-brand-link" : "text-white/70"
            )}>
              {m.isStaff ? "Boostora support" : "You"} · {formatDateTime(m.createdAt)}
            </p>
            <p className="whitespace-pre-wrap text-body">{m.body}</p>
          </li>
        ))}
      </ul>

      {closed ? (
        <Alert tone="info">
          This ticket is closed. Open a new ticket if you still need help.
        </Alert>
      ) : (
        <form onSubmit={send} className="space-y-2.5">
          <Textarea
            aria-label="Your reply"
            rows={3}
            maxLength={4000}
            placeholder="Write a reply"
            value={text}
            onChange={e => setText(e.target.value)}
          />
          <Button type="submit" block loading={busy} disabled={!text.trim()}>
            <Send className="h-4 w-4" aria-hidden />
            Send reply
          </Button>
        </form>
      )}

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Close this ticket?"
        description="You will not be able to reply to it afterwards."
        confirmLabel="Close ticket"
        loading={closing}
        onConfirm={doClose}
      />
    </div>
  );
}
