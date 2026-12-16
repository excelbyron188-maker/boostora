"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CalendarClock, ExternalLink, Play, Users } from "lucide-react";
import { PlatformChip } from "@/components/earner/task-card";
import { ProofForm } from "@/components/earner/proof-form";
import { ProofImage } from "@/components/earner/proof-image";
import { ScreenHeader } from "@/components/earner/screen-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { getTask, startTask, type TaskDetail } from "@/lib/earner-api";
import { formatDate, formatDateTime, humanize, platformLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { errorMessage, useApi } from "@/lib/use-api";
import { ApiError } from "@/lib/api";
import { secondsUntil } from "@/lib/earner-rules";
import { useNow } from "@/lib/use-now";

const isWebLink = (u: string) => /^https?:\/\//i.test(u);

export default function TaskDetailPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const { toast } = useToast();
  const state = useApi(s => getTask(taskId, s), [taskId]);
  const [starting, setStarting] = React.useState(false);
  const t = state.data;
  const now = useNow(1000, !!t?.myStart);

  async function start(task: TaskDetail) {
    setStarting(true);
    try { await startTask(task.id); state.reload(); toast({ kind: "success", title: "Task started", message: "Open the link, do the task, then come back to send your proof." }); }
    catch (e) { toast({ kind: "error", title: "Could not start the task", message: errorMessage(e) }); state.reload(); }
    finally { setStarting(false); }
  }

  if (!t && state.loading) return <div className="space-y-4"><ScreenHeader title="Task" backHref="/earner/tasks" /><Skeleton className="h-40 w-full rounded-card" /><Skeleton className="h-32 w-full rounded-card" /></div>;
  if (!t) {
    const gone = state.error instanceof ApiError && state.error.status === 404;
    return <div className="space-y-4"><ScreenHeader title="Task" backHref="/earner/tasks" /><ErrorState title={gone ? "This task is no longer available" : "Could not load the task"} message={gone ? "It may be full, finished or expired." : state.error?.message} onRetry={gone ? undefined : state.reload} /></div>;
  }

  // A start only lasts a limited time; once it runs out the person presses Start again.
  const started = !!t.myStart && t.myStatus === "STARTED" && secondsUntil(t.myStart.expiresAt, now) > 0;
  const startExpired = !!t.myStart && t.myStatus === "STARTED" && !started;
  const latest = t.mySubmissions[0];
  return (
    <div className="space-y-4">
      <ScreenHeader title="Task details" backHref="/earner/tasks" />

      <Card><CardContent className="space-y-3">
        <div className="flex items-start gap-3">
          <PlatformChip platform={t.platform} />
          <div className="min-w-0 flex-1"><h2 className="text-section font-bold leading-6">{t.title}</h2><p className="text-small text-muted-foreground">{platformLabel(t.platform)} · {humanize(t.engagementType)}</p></div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-brand-pale p-3"><p className="text-meta text-muted-foreground">You earn</p><p className="text-[22px] font-bold tabular-nums text-brand-ink">{formatNaira(t.rewardKobo, { hideKobo: true })}</p></div>
          <div className="rounded-2xl bg-subtle p-3"><p className="flex items-center gap-1 text-meta text-muted-foreground"><Users className="h-3 w-3" aria-hidden />Spots left</p><p className="text-[22px] font-bold tabular-nums">{t.spotsLeft}<span className="text-small font-medium text-muted-foreground"> / {t.requiredQuantity}</span></p></div>
        </div>
        {t.expiresAt && <p className="flex items-center gap-1.5 text-small text-muted-foreground"><CalendarClock className="h-4 w-4" aria-hidden />Ends {formatDateTime(t.expiresAt)}</p>}
        {t.myStatus !== "NOT_STARTED" && <div className="flex items-center gap-2 text-small"><span className="text-muted-foreground">Your status</span><StatusBadge status={t.myStatus === "STARTED" ? "IN_PROGRESS" : t.myStatus} /></div>}
      </CardContent></Card>

      <section className="space-y-2">
        <h3 className="text-title font-semibold">What to do</h3>
        <p className="whitespace-pre-wrap rounded-card border border-border p-3.5 text-body text-foreground/90">{t.instructions}</p>
        <p className="text-small text-muted-foreground">Proof needed: {t.proofRequirements}</p>
      </section>

      {latest?.status === "REJECTED" && (
        <Alert tone="error" title={latest.blocksResubmission ? "Rejected — closed for you" : "Your last submission was rejected"}>
          {latest.reviewReason ?? "No reason was given."}
          {!latest.blocksResubmission && t.canStart && ` You have ${t.attemptsLeft} ${t.attemptsLeft === 1 ? "attempt" : "attempts"} left.`}
        </Alert>
      )}
      {latest?.status === "PENDING" && <Alert tone="info" title="Waiting for review">Submitted {formatDateTime(latest.createdAt)}. You will be notified when a reviewer decides. {formatNaira(latest.rewardKobo, { hideKobo: true })} is credited once approved.</Alert>}
      {latest?.status === "APPROVED" && <Alert tone="success" title="Approved">{formatNaira(latest.rewardKobo, { hideKobo: true })} was added to your wallet.</Alert>}

      {startExpired && <Alert tone="warning" title="Your start has expired">Press Start again to get a fresh window, then send your proof.</Alert>}
      {started && t.myStart ? (
        <div className="space-y-4">
          <Card className="border-brand-green/30 bg-brand-pale"><CardContent className="space-y-3">
            <p className="text-body font-semibold text-brand-ink">Step 1 — do the task</p>
            {isWebLink(t.targetUrl)
              ? <Button asChild block variant="dark"><a href={t.targetUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden />Open {platformLabel(t.platform)} link</a></Button>
              : <p className="break-all text-small">{t.targetUrl}</p>}
            <p className="text-meta text-muted-foreground">Your start is valid until {formatDateTime(t.myStart.expiresAt)}. Come back here afterwards to send your proof.</p>
          </CardContent></Card>
          <Card><CardContent><ProofForm task={t} onSubmitted={state.reload} /></CardContent></Card>
        </div>
      ) : t.canStart ? (
        <Button block size="lg" loading={starting} onClick={() => start(t)}><Play className="h-4 w-4" aria-hidden />{latest?.status === "REJECTED" ? "Try again" : startExpired ? "Start again" : "Start task"}</Button>
      ) : t.myStatus === "NOT_STARTED" || t.myStatus === "REJECTED" || t.myStatus === "CANCELLED" || startExpired ? (
        <Alert tone="warning" title="You cannot start this task">{t.cannotStartReason ?? "It is not available to you right now."}</Alert>
      ) : null}

      {t.mySubmissions.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between"><h3 className="text-title font-semibold">Your submissions</h3><Link href="/earner/tasks/history" className="text-small font-semibold text-brand-link">All history</Link></div>
          {t.mySubmissions.map(s => (
            <Card key={s.id}><CardContent className="space-y-2 p-3.5">
              <div className="flex items-center justify-between"><StatusBadge status={s.status} /><span className="text-meta text-muted-foreground">{formatDate(s.createdAt)}</span></div>
              {s.proofText && <p className="text-small">Username: <span className="font-semibold">{s.proofText}</span></p>}
              {s.proofUrl && <p className="break-all text-small">Link: {s.proofUrl}</p>}
              {s.proofFileKey && <ProofImage fileKey={s.proofFileKey} />}
              {s.status === "REJECTED" && s.reviewReason && <p className="text-small text-error">{s.reviewReason}</p>}
            </CardContent></Card>
          ))}
        </section>
      )}
    </div>
  );
}
