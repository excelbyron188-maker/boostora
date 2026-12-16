"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { SectionHeading } from "@/components/app/section-heading";
import { ProgressBar } from "@/components/advertiser/campaign-card";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { changeCampaignStatus, getCampaign, getCampaignHistory, increaseCampaign, submitDraft, type CampaignAction, type CampaignDetail } from "@/lib/advertiser-api";
import { ACTION_COPY, availableActions, canIncrease, eventLabel, parseQuantity } from "@/lib/advertiser-rules";
import { newIdempotencyKey } from "@/lib/earner-rules";
import { formatDateTime, humanize, platformLabel } from "@/lib/format";
import { formatNaira, parseNairaToKobo } from "@/lib/money";
import { ApiError } from "@/lib/api";
import { errorMessage, useApi } from "@/lib/use-api";

export default function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const state = useApi(s => getCampaign(id, s), [id]);
  const history = useApi(s => getCampaignHistory(id, s), [id]);
  const [pending, setPending] = React.useState<CampaignAction | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [increaseOpen, setIncreaseOpen] = React.useState(false);
  const c = state.data;

  const refresh = () => { state.reload(); history.reload(); };

  async function runAction() {
    if (!pending) return;
    setBusy(true);
    try {
      const r = await changeCampaignStatus(id, pending);
      const message = r.refundedKobo > 0 ? `${formatNaira(r.refundedKobo)} unspent funds were returned to your wallet.` : r.toppedUpKobo > 0 ? `${formatNaira(r.toppedUpKobo)} was reserved from your wallet to fund the campaign.` : undefined;
      toast({ kind: "success", title: `Campaign ${pending === "PAUSE" ? "paused" : pending === "RESUME" ? "resumed" : pending === "STOP" ? "stopped" : "cancelled"}`, message });
      setPending(null); refresh();
    } catch (e) { toast({ kind: "error", title: "Could not change the campaign", message: errorMessage(e) }); setPending(null); refresh(); }
    finally { setBusy(false); }
  }

  async function payDraft() {
    setBusy(true);
    try { await submitDraft(id); toast({ kind: "success", title: "Campaign submitted", message: "It will go live once it is approved." }); refresh(); }
    catch (e) { toast({ kind: "error", title: "Could not submit the draft", message: errorMessage(e) }); }
    finally { setBusy(false); }
  }

  if (!c) return (
    <div className="space-y-4"><ScreenHeader title="Campaign" backHref="/advertiser/campaigns" />
      {state.loading ? <><Skeleton className="h-32 w-full rounded-card" /><Skeleton className="h-40 w-full rounded-card" /></>
        : <ErrorState title={state.error?.status === 404 ? "Campaign not found" : "Could not load the campaign"} message={state.error?.message} onRetry={state.error?.status === 404 ? undefined : state.reload} />}</div>
  );

  const actions = availableActions(c);
  const e = c.expenditure;
  return (
    <div className="space-y-5">
      <ScreenHeader title={c.title} backHref="/advertiser/campaigns" />
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2"><span className="text-small text-muted-foreground">{platformLabel(c.platform)} · {humanize(c.engagementType)}</span><StatusBadge status={c.status} /></div>
        <ProgressBar percent={c.progressPercent} label="Delivery progress" />
        <div className="grid grid-cols-3 gap-2 text-center">
          <Num label="Delivered" value={c.completedCount} /><Num label="Remaining" value={c.remainingQuantity} /><Num label="Ordered" value={c.quantity} />
        </div>
        <a href={c.targetUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 break-all text-small font-semibold text-brand-link"><ExternalLink className="h-4 w-4 shrink-0" aria-hidden />{c.targetUrl}</a>
        {c.instructions && <p className="whitespace-pre-wrap rounded-xl bg-subtle p-3 text-small">{c.instructions}</p>}
      </Card>

      {c.status === "REJECTED" && <Alert tone="error" title="Campaign rejected">{c.reviewReason ?? "This campaign was not approved."} Held funds were returned to your wallet.</Alert>}
      {c.status === "PENDING_APPROVAL" && <Alert tone="info">This campaign is waiting for approval. It goes live once it is approved.</Alert>}
      {c.status === "DRAFT" && <Alert tone="info" title="Draft">Not paid for yet. Submitting charges today’s price from your wallet.</Alert>}

      {c.status === "DRAFT" && <Button block loading={busy} onClick={payDraft}>Pay and submit</Button>}
      {(actions.length > 0 || canIncrease(c.status)) && (
        <div className="flex flex-wrap gap-2">
          {canIncrease(c.status) && <Button size="sm" variant="soft" onClick={() => setIncreaseOpen(true)}><Plus className="h-4 w-4" aria-hidden />Add quantity</Button>}
          {actions.map(a => <Button key={a} size="sm" variant={ACTION_COPY[a].danger ? "outline" : "soft"} onClick={() => setPending(a)}>{ACTION_COPY[a].label}</Button>)}
        </div>
      )}

      <section>
        <SectionHeading title="Money" />
        <Card className="space-y-2 p-4">
          <Line label="Price each" value={formatNaira(c.unitPriceKobo)} />
          <Line label="Campaign total" value={formatNaira(c.budgetKobo)} />
          <Line label="Spent on delivered work" value={formatNaira(e.spentKobo)} />
          <Line label="Still held" value={formatNaira(e.heldKobo)} />
          <Line label="Returned to wallet" value={formatNaira(e.returnedKobo)} />
          <Line label="Net spend" value={formatNaira(e.netSpendKobo)} strong />
        </Card>
      </section>

      <Alert tone="info" title="How campaign funds are returned">
        When you pause, stop or cancel a campaign, unspent campaign funds are credited automatically to your Boostora wallet. Funds reserved for submissions still under review remain held until those submissions are decided. Money already spent on completed engagements is not refundable. Resuming a paused campaign re-reserves the amount needed from your available wallet balance.
      </Alert>

      <section>
        <SectionHeading title="History" />
        {history.data === null ? (history.loading ? <Skeleton className="h-24 w-full rounded-card" /> : <ErrorState message={history.error?.message} onRetry={history.reload} />) : (
          <ol className="divide-y divide-border rounded-card border border-border bg-card">
            {history.data.items.map(ev => (
              <li key={ev.id} className="flex items-start justify-between gap-3 p-3.5">
                <div className="min-w-0"><p className="text-body font-semibold">{eventLabel(ev.type)}</p>{ev.note && <p className="text-meta text-muted-foreground">{ev.note}</p>}<p className="text-meta text-muted-foreground">{formatDateTime(ev.createdAt)}</p></div>
                {ev.amountKobo ? <span className="text-small font-semibold tabular-nums">{formatNaira(ev.amountKobo, { hideKobo: true })}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <ConfirmDialog open={pending !== null} onOpenChange={o => !o && !busy && setPending(null)} loading={busy} onConfirm={runAction}
        title={pending ? ACTION_COPY[pending].title : ""} description={pending ? ACTION_COPY[pending].description : undefined} confirmLabel={pending ? ACTION_COPY[pending].confirm : "Confirm"} danger={pending ? ACTION_COPY[pending].danger : false} />
      <IncreaseDialog open={increaseOpen} onOpenChange={setIncreaseOpen} c={c} onDone={refresh} />
    </div>
  );
}

const Num = ({ label, value }: { label: string; value: number }) => <div className="rounded-xl bg-brand-pale py-2"><p className="text-title font-bold tabular-nums">{value.toLocaleString("en-NG")}</p><p className="text-meta text-muted-foreground">{label}</p></div>;
const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => <div className="flex items-center justify-between gap-3"><span className="text-small text-muted-foreground">{label}</span><span className={`tabular-nums ${strong ? "text-title font-bold" : "text-body font-medium"}`}>{value}</span></div>;

function IncreaseDialog({ open, onOpenChange, c, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; c: CampaignDetail; onDone: () => void }) {
  const { toast } = useToast();
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const keyRef = React.useRef<string | null>(null);
  const qty = parseQuantity(value);
  const cost = qty !== null && Number.isSafeInteger(qty * c.unitPriceKobo) ? qty * c.unitPriceKobo : null; // preview only: the API charges the price it holds for this campaign
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (qty === null) { setError("Enter a whole number of at least 1."); return; }
    setBusy(true); setError(null); keyRef.current ??= newIdempotencyKey();
    try { const r = await increaseCampaign(c.id, qty, keyRef.current); toast({ kind: "success", title: "Quantity increased", message: `${formatNaira(r.chargedKobo)} was held from your wallet.` }); setValue(""); keyRef.current = null; onOpenChange(false); onDone(); }
    catch (err) { setError(errorMessage(err)); if (err instanceof ApiError && err.status < 500 && err.status !== 0) keyRef.current = null; } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={o => !busy && onOpenChange(o)}>
      <DialogContent variant="sheet" title="Add quantity" description={`Extra engagements are charged at this campaign’s price of ${formatNaira(c.unitPriceKobo)} each.`}>
        <form onSubmit={go} className="space-y-3" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <Field id="inc-qty" label="Extra engagements" hint={cost !== null ? `About ${formatNaira(cost)} will be held from your wallet.` : undefined}>
            <Input id="inc-qty" inputMode="numeric" value={value} onChange={e => { setValue(e.target.value); keyRef.current = null; }} placeholder="e.g. 50" />
          </Field>
          <Button type="submit" block loading={busy}>Add and pay</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

