"use client";
import Link from "next/link";
import * as React from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/app/status-badge";
import { Loadable } from "@/components/earner/loadable";
import { Kv, ReasonDialog, Section, useRun } from "@/components/admin/kit";
import { adminCampaignAction, approveCampaign, getAdminCampaign, rejectCampaign, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { campaignAdminActions } from "@/lib/admin-rules";
import { formatDateTime, humanize, platformLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";

export default function CampaignDetail() {
  const { id } = useParams<{ id: string }>();
  const state = useApi<R>(s => getAdminCampaign(id, s), [id]);
  const { run } = useRun();
  const [approve, setApprove] = React.useState(false); const [reject, setReject] = React.useState(false);
  const [act, setAct] = React.useState<{ action: string; label: string } | null>(null);
  return (
    <div className="space-y-5">
      <Link href="/admin/campaigns" className="inline-flex items-center gap-1.5 text-small font-medium text-brand-link"><ArrowLeft className="h-4 w-4" />All campaigns</Link>
      <Loadable state={state}>{d => {
        const c = d.campaign as R, adv = d.advertiser as R; const e = c.expenditure as R;
        const link = /^https?:\/\//i.test(c.targetUrl) ? c.targetUrl : null;
        return (<>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-page font-bold">{c.title}</h1><p className="text-body text-muted-foreground">{platformLabel(c.platform)} · {humanize(c.engagementType)} · by <Link className="text-brand-ink hover:underline" href={`/admin/users/${adv.id}`}>@{adv.username}</Link></p><div className="mt-2"><StatusBadge status={c.status} /></div></div>
            <div className="flex flex-wrap gap-2">
              {c.status === "PENDING_APPROVAL" && <><Button variant="outline" onClick={() => setReject(true)}>Reject</Button><Button onClick={() => setApprove(true)}>Approve</Button></>}
              {campaignAdminActions(c.status).map(a => <Button key={a.action} variant={a.action === "STOP" ? "danger" : "outline"} onClick={() => setAct(a)}>{a.label}</Button>)}
            </div>
          </div>
          {c.status === "REJECTED" && c.reviewReason && <Alert tone="error" title="Rejected">{c.reviewReason}</Alert>}
          {c.status === "PENDING_APPROVAL" && adv.status !== "ACTIVE" && <Alert tone="warning">This advertiser’s account is {humanize(adv.status)}. A campaign can only be approved while the account is active.</Alert>}
          {d.pricing.currentRule && (d.pricing.currentRule.unitPriceKobo !== d.pricing.campaignUnitPriceKobo) && <Alert tone="info">The price list has changed since this campaign was created. The campaign keeps its own price ({formatNaira(d.pricing.campaignUnitPriceKobo)} each).</Alert>}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card><CardHeader><CardTitle>Order</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              <Kv label="Target">{link ? <a className="inline-flex items-center gap-1 text-brand-link hover:underline" href={link} target="_blank" rel="noopener noreferrer">Open<ExternalLink className="h-3 w-3" /></a> : c.targetUrl}</Kv>
              <Kv label="Quantity">{c.completedCount} / {c.quantity} done ({c.remainingQuantity} left)</Kv><Kv label="Price each">{formatNaira(c.unitPriceKobo)}</Kv><Kv label="Earner reward each">{formatNaira(c.earnerRewardKobo)}</Kv>
              <Kv label="Submissions to review">{d.submissionsAwaitingReview}</Kv><Kv label="Submitted">{formatDateTime(c.submittedAt)}</Kv></dl>
              {c.instructions && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-subtle p-3 text-body">{c.instructions}</p>}</CardContent></Card>
            <Card><CardHeader><CardTitle>Money</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              <Kv label="Budget">{formatNaira(c.budgetKobo)}</Kv><Kv label="Held / funded">{formatNaira(e.fundedKobo)}</Kv><Kv label="Spent">{formatNaira(e.spentKobo)}</Kv><Kv label="Returned to advertiser">{formatNaira(e.returnedKobo)}</Kv><Kv label="Net spend">{formatNaira(e.netSpendKobo)}</Kv>
              <Kv label="Advertiser wallet available">{formatNaira(d.advertiserWalletAvailableKobo)}</Kv></dl></CardContent></Card>
          </div>
          {d.refundRequests.length > 0 && <Section title="Refund requests"><ul className="space-y-2">{d.refundRequests.map((r: R) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-card p-3 text-body"><span>{formatNaira(r.amountKobo)} · {r.reason}</span><span className="flex items-center gap-2"><StatusBadge status={r.status} />{r.status === "PENDING" && <Button size="sm" variant="outline" asChild><Link href="/admin/campaigns/refunds">Decide</Link></Button>}</span></li>)}</ul></Section>}
          <Section title="History"><ul className="space-y-1.5">{d.events.slice().reverse().map((ev: R) => <li key={ev.id} className="flex flex-wrap justify-between gap-2 rounded-card border border-border bg-card px-3 py-2 text-small"><span>{humanize(ev.type)}{ev.amountKobo ? ` · ${formatNaira(ev.amountKobo)}` : ""}{ev.quantityDelta ? ` · ${ev.quantityDelta > 0 ? "+" : ""}${ev.quantityDelta}` : ""}{ev.note ? ` — ${ev.note}` : ""}</span><span className="text-muted-foreground">{formatDateTime(ev.createdAt)}</span></li>)}</ul></Section>

          <ConfirmDialog open={approve} onOpenChange={setApprove} title="Approve this campaign?" description="The held payment is checked, an earner task is created and the campaign goes live right away." confirmLabel="Approve and go live"
            onConfirm={async () => { setApprove(false); await run("approve", () => approveCampaign(id), "Campaign approved and live", state.reload); }} />
          <ReasonDialog open={reject} onOpenChange={setReject} title="Reject this campaign?" description="The advertiser sees your reason and the held money is returned to their wallet." label="Reason for the advertiser" danger confirmLabel="Reject" onSubmit={r => run("reject", () => rejectCampaign(id, r), "Campaign rejected", state.reload)} />
          <ReasonDialog open={!!act} onOpenChange={o => !o && setAct(null)} title={`${act?.label} this campaign?`} description={act?.action === "STOP" ? "Unspent funds are returned to the advertiser's Boostora wallet. This cannot be undone." : act?.action === "PAUSE" ? "Unspent funds are returned to the advertiser's Boostora wallet. Resuming will re-reserve the funds needed for remaining work." : act?.action === "RESUME" ? "The required funds are re-reserved from the advertiser's wallet before tasks become available again." : "The advertiser is told why."} label="Reason (the advertiser sees it)" danger={act?.action === "STOP"} confirmLabel={act?.label} onSubmit={r => run("act", () => adminCampaignAction(id, act!.action, r), `Campaign ${({ PAUSE: "paused", RESUME: "resumed", STOP: "stopped" } as Record<string, string>)[act!.action]}`, state.reload)} />
        </>);
      }}</Loadable>
    </div>
  );
}
