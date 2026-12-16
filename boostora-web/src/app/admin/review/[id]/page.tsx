"use client";
import Link from "next/link";
import * as React from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/app/status-badge";
import { Loadable } from "@/components/earner/loadable";
import { ProofImage } from "@/components/earner/proof-image";
import { Kv, Section, useRun } from "@/components/admin/kit";
import { decideSubmission, getSubmission, type R } from "@/lib/admin-api";
import { errorMessage, useApi } from "@/lib/use-api";
import { REVIEW_CODE_LABELS, reasonOk, riskTone } from "@/lib/admin-rules";
import { formatDateTime, humanize, platformLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { useToast } from "@/components/ui/toast";

const safeUrl = (u?: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

export default function SubmissionReview() {
  const { id } = useParams<{ id: string }>();
  const state = useApi<R>(s => getSubmission(id, s), [id]);
  const { toast } = useToast();
  const [mode, setMode] = React.useState<"APPROVE" | "REJECT" | null>(null);
  const [reason, setReason] = React.useState(""); const [code, setCode] = React.useState("INVALID_PROOF");
  const [block, setBlock] = React.useState(false); const [ack, setAck] = React.useState(false);
  const [busy, setBusy] = React.useState(false); const [err, setErr] = React.useState<string | null>(null);
  const { run } = useRun(); void run;
  const open = (m: "APPROVE" | "REJECT") => { setMode(m); setReason(""); setBlock(false); setAck(false); setErr(null); };

  return (
    <div className="space-y-5">
      <Link href="/admin/review" className="inline-flex items-center gap-1.5 text-small font-medium text-brand-link"><ArrowLeft className="h-4 w-4" />Review queue</Link>
      <Loadable state={state}>{d => {
        const s = d.submission as R, ev = d.evidence as R, earner = d.earner as R | null;
        const openFlags = (d.flags as R[]).filter(f => f.status === "OPEN");
        const needsAck = openFlags.some(f => f.severity === "HIGH") || earner?.user?.status === "RESTRICTED";
        const submit = async () => {
          if (mode === "REJECT" && !reasonOk(reason)) return setErr("Write the reason the earner will see (at least 5 characters).");
          setBusy(true); setErr(null);
          try {
            await decideSubmission(id, mode === "APPROVE" ? { decision: "APPROVE", acknowledgeFlags: ack || undefined } : { decision: "REJECT", reason: reason.trim(), reasonCode: code, blockResubmission: block || undefined });
            toast({ kind: "success", title: mode === "APPROVE" ? "Approved and rewarded" : "Rejected" }); setMode(null); state.reload();
          } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
        };
        return (<>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-page font-bold">{s.task?.title}</h1><p className="text-body text-muted-foreground">{platformLabel(s.task?.platform ?? "")} · {humanize(s.task?.engagementType ?? "")} · reward {formatNaira(s.rewardKobo)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={s.status} />{s.riskScore > 0 && <Badge tone={riskTone(s.riskLevel)}>{humanize(s.riskLevel)} risk</Badge>}</div></div>
            {s.status === "PENDING" && <div className="flex gap-2"><Button variant="outline" onClick={() => open("REJECT")}>Reject</Button><Button onClick={() => open("APPROVE")}>Approve</Button></div>}
          </div>
          {s.status !== "PENDING" && <Alert tone="info">{humanize(s.status)}{s.reviewCode ? ` · ${REVIEW_CODE_LABELS[s.reviewCode] ?? humanize(s.reviewCode)}` : ""}{s.reviewReason ? `: ${s.reviewReason}` : ""}{s.reviewedAt ? ` (${formatDateTime(s.reviewedAt)})` : ""}</Alert>}
          {openFlags.length > 0 && <Alert tone="warning" title="Open fraud flags">{openFlags.map(f => <span key={f.id} className="block">{humanize(f.severity)} · {f.summary}</span>)}</Alert>}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card><CardHeader><CardTitle>Evidence</CardTitle></CardHeader><CardContent className="space-y-3">
              <p className="text-small text-muted-foreground">The task asked for: <strong className="text-foreground">{humanize(d.taskRequirement.proofType)}</strong></p>
              {ev.screenshot ? <ProofImage fileKey={ev.screenshot.key} removed={!!ev.screenshot.removed} /> : <p className="text-body text-muted-foreground">No screenshot.</p>}
              <dl className="divide-y divide-border">
                <Kv label="Username given">{ev.username ? `@${ev.username}` : "—"}</Kv>
                <Kv label="Link given">{safeUrl(ev.link) ? <a className="inline-flex items-center gap-1 text-brand-link hover:underline" href={safeUrl(ev.link)!} target="_blank" rel="noopener noreferrer">Open<ExternalLink className="h-3 w-3" /></a> : ev.link ? <span className="text-error">Not a web link</span> : "—"}</Kv>
                <Kv label="Note">{ev.text || "—"}</Kv><Kv label="Submitted from IP">{ev.submittedIp || "—"}</Kv>
                <Kv label="Time from start to submit">{s.elapsedSecondsAfterStart !== null ? `${s.elapsedSecondsAfterStart} s` : "—"}</Kv>
              </dl></CardContent></Card>
            <Card><CardHeader><CardTitle>What the task required</CardTitle></CardHeader><CardContent className="space-y-3">
              <p className="whitespace-pre-wrap text-body">{d.taskRequirement.instructions}</p>
              {safeUrl(d.taskRequirement.targetUrl) && <a className="inline-flex items-center gap-1 text-small font-medium text-brand-link hover:underline" href={safeUrl(d.taskRequirement.targetUrl)!} target="_blank" rel="noopener noreferrer">Open the target<ExternalLink className="h-3 w-3" /></a>}
              <dl className="divide-y divide-border"><Kv label="Submitted">{formatDateTime(s.createdAt)}</Kv><Kv label="Attempts left for this earner">{d.earnerAttemptsOnThisTask.attemptsLeft}</Kv></dl>
            </CardContent></Card>
            {earner && <Card><CardHeader><CardTitle>Earner</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              <Kv label="Account"><Link className="text-brand-ink hover:underline" href={`/admin/users/${earner.user?.id}`}>@{earner.user?.username}</Link> <StatusBadge status={earner.user?.status ?? ""} /></Kv>
              <Kv label="Risk level">{humanize(earner.riskLevel)}</Kv><Kv label="Flags (open / confirmed)">{earner.flags.open} / {earner.flags.confirmed}</Kv>
              <Kv label="Rejection rate, last 7 days">{earner.last7Days.rejectionRatePercent === null ? "—" : `${earner.last7Days.rejectionRatePercent}%`}</Kv>
              <Kv label="Invalid-evidence rejections">{earner.invalidEvidenceRejections}</Kv><Kv label="Pending withdrawals">{earner.pendingWithdrawals}</Kv>
            </dl>{earner.otherEarnersOnSameIp?.length > 0 && <p className="mt-2 text-small text-warning">Same IP as: {earner.otherEarnersOnSameIp.map((o: R) => `@${o.username}`).join(", ")}</p>}</CardContent></Card>}
            <Card><CardHeader><CardTitle>Duplicate checks</CardTitle></CardHeader><CardContent className="space-y-2 text-body">
              {d.sameProofElsewhere.length === 0 ? <p className="text-muted-foreground">This proof was not used in any other submission.</p> :
                <><p className="text-warning">The same screenshot, link or username appears in {d.sameProofElsewhere.length} other submission(s):</p><ul className="space-y-1">{d.sameProofElsewhere.map((r: R) => <li key={r.id} className="flex justify-between gap-2"><Link className="text-brand-ink hover:underline" href={`/admin/review/${r.id}`}>@{r.user?.username}</Link><span className="text-muted-foreground">{humanize(r.status)}</span></li>)}</ul></>}
              {d.otherEarnersOnSameIpLast24h.length > 0 && <p className="text-warning">Other earners from the same IP in 24 h: {d.otherEarnersOnSameIpLast24h.map((o: R) => `@${o.username}`).join(", ")}</p>}
            </CardContent></Card>
          </div>

          {d.earnerAttemptsOnThisTask.attempts.length > 1 && <Section title="Attempts on this task"><ul className="space-y-1.5">{d.earnerAttemptsOnThisTask.attempts.map((a: R) => <li key={a.id} className="flex flex-wrap justify-between gap-2 rounded-card border border-border bg-card px-3 py-2 text-body"><span>{formatDateTime(a.createdAt)} <StatusBadge status={a.status} /></span><span className="text-muted-foreground">{a.reviewReason ?? ""}</span></li>)}</ul></Section>}
          {d.auditTrail.length > 0 && <Section title="History"><ul className="space-y-1.5">{d.auditTrail.map((a: R, i: number) => <li key={i} className="flex justify-between gap-2 rounded-card border border-border bg-card px-3 py-2 text-small"><span>{humanize(a.action)}</span><span className="text-muted-foreground">{formatDateTime(a.createdAt)}</span></li>)}</ul></Section>}

          <Dialog open={!!mode} onOpenChange={o => { if (!o && !busy) setMode(null); }}>
            <DialogContent title={mode === "APPROVE" ? "Approve this submission?" : "Reject this submission?"} description={mode === "APPROVE" ? `${formatNaira(s.rewardKobo)} is added to the earner’s wallet, once.` : "The earner sees your reason. Be specific so they can fix it next time."}>
              <div className="space-y-3">
                {mode === "REJECT" && <>
                  <div><label htmlFor="rc" className="mb-1.5 block text-small font-medium">Reason type</label>
                    <Select id="rc" value={code} onChange={e => setCode(e.target.value)}>{(d.reviewCodes as string[]).filter(c => c !== "APPROVED_OK").map(c => <option key={c} value={c}>{REVIEW_CODE_LABELS[c] ?? humanize(c)}</option>)}</Select></div>
                  <div><label htmlFor="rr" className="mb-1.5 block text-small font-medium">Reason the earner will see</label><Textarea id="rr" rows={3} value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} /></div>
                  <label className="flex items-start gap-2 text-body"><input type="checkbox" className="mt-1" checked={block} onChange={e => setBlock(e.target.checked)} />Final rejection: this earner may not try this task again</label>
                </>}
                {mode === "APPROVE" && needsAck && <label className="flex items-start gap-2 text-body"><input type="checkbox" className="mt-1" checked={ack} onChange={e => setAck(e.target.checked)} />I have read the fraud flags{earner?.user?.status === "RESTRICTED" ? " and know this earner is restricted" : ""} and still want to approve.</label>}
                {err && <Alert tone="error">{err}</Alert>}
                <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setMode(null)} disabled={busy}>Cancel</Button>
                  <Button variant={mode === "REJECT" ? "danger" : "primary"} onClick={submit} loading={busy} disabled={mode === "APPROVE" && needsAck && !ack}>{mode === "APPROVE" ? "Approve" : "Reject"}</Button></div>
              </div>
            </DialogContent>
          </Dialog>
        </>);
      }}</Loadable>
    </div>
  );
}
