"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { recordManualDeposit, getPendingManualDeposits, decideManualDeposit, type R } from "@/lib/admin-api";
import { errorMessage } from "@/lib/use-api";
import { formatNaira, parseNairaToKobo } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { useSession } from "@/components/auth/session-provider";

/** Requests a manual advertiser wallet credit after an offline transfer is confirmed. A different administrator must approve it. */
export function ManualDepositDialog({ target, onClose, onDone }: { target: { id: string; username: string } | null; onClose: () => void; onDone?: () => void }) {
  const { toast } = useToast();
  const [amount, setAmount] = React.useState("");
  const [ref, setRef] = React.useState("");
  const [note, setNote] = React.useState("");
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  React.useEffect(() => { if (target) { setAmount(""); setRef(""); setNote(""); setCurrentPassword(""); setErr(null); setConfirm(false); } }, [target]);
  const kobo = parseNairaToKobo(amount);
  const next = () => {
    if (!kobo || kobo <= 0) return setErr("Enter the amount in naira, for example 25000 or 25,000.50.");
    if (ref.trim().length < 3) return setErr("Enter the bank transfer reference (at least 3 characters).");
    if (note.trim().length < 5) return setErr("Add a note explaining how the transfer was confirmed.");
    if (!currentPassword) return setErr("Enter your current admin password.");
    setErr(null); setConfirm(true);
  };
  const submit = async () => {
    if (!target || !kobo) return;
    setBusy(true); setErr(null);
    try { await recordManualDeposit({ userId: target.id, amountKobo: kobo, externalReference: ref.trim(), note: note.trim(), currentPassword }); toast({ kind: "success", title: "Approval requested", message: `${formatNaira(kobo)} is awaiting approval from a different administrator.` }); onDone?.(); onClose(); }
    catch (e) { setErr(errorMessage(e)); setConfirm(false); } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!target} onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent title={`Request a manual deposit for @${target?.username ?? ""}`} description="Use this only after you have confirmed the money in your bank account. No payment provider is contacted.">
        <div className="space-y-3">
          {!confirm ? (<>
            <Field id="dep-amount" label="Amount (₦)" error={undefined}><Input id="dep-amount" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="25,000" /></Field>
            <Field id="dep-ref" label="Bank transfer reference" hint="The same reference cannot be used twice."><Input id="dep-ref" value={ref} onChange={e => setRef(e.target.value)} maxLength={100} /></Field>
            <Field id="dep-note" label="Confirmation note"><Input id="dep-note" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="How the bank transfer was confirmed" /></Field>
            <Field id="dep-password" label="Current admin password"><Input id="dep-password" type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} /></Field>
          </>) : <Alert tone="warning" title="Please confirm">Submit a request to credit <strong>{kobo ? formatNaira(kobo) : ""}</strong> to @{target?.username}. A different administrator must approve it before the wallet is credited.</Alert>}
          {err && <Alert tone="error">{err}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => (confirm ? setConfirm(false) : onClose())} disabled={busy}>{confirm ? "Back" : "Cancel"}</Button>
            {confirm ? <Button onClick={submit} loading={busy}>Request approval</Button> : <Button onClick={next}>Review</Button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}


export function PendingManualDeposits() {
  const state = useApi(s => getPendingManualDeposits(s), []);
  const { user } = useSession();
  const { toast } = useToast();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  async function decide(item: R, decision: "APPROVE" | "REJECT") {
    const currentPassword = window.prompt("Enter your current admin password to confirm this decision:") || "";
    if (!currentPassword) return;
    const note = window.prompt("Enter a decision note (at least 5 characters):") || "";
    if (note.trim().length < 5) { setError("A decision note of at least 5 characters is required."); return; }
    setBusyId(item.id); setError(null);
    try { await decideManualDeposit(item.id, decision, note.trim(), currentPassword); toast({ kind: "success", title: decision === "APPROVE" ? "Deposit approved" : "Request rejected" }); state.reload(); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusyId(null); }
  }
  return <section className="space-y-3 rounded-2xl border border-border p-4">
    <div><h2 className="font-semibold">Pending manual deposits</h2><p className="text-sm text-muted-foreground">A different administrator must decide each request. Approval is the only step that credits the wallet.</p></div>
    {error && <Alert tone="error">{error}</Alert>}
    {state.loading && !state.data ? <p className="text-sm text-muted-foreground">Loading requests…</p> : state.error ? <Alert tone="error">{state.error.message}</Alert> : !state.data?.items.length ? <p className="text-sm text-muted-foreground">No requests are waiting for approval.</p> : <ul className="space-y-2">{state.data.items.map(item => <li key={item.id} className="rounded-xl bg-subtle p-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">@{item.advertiser?.username} · {formatNaira(item.amountKobo)}</p><p className="text-xs text-muted-foreground">Ref: {item.externalReference} · Requested by @{item.requestedBy?.username}{item.requestedBy?.id === user?.id ? " (you cannot approve your own request)" : ""}</p><p className="mt-1 text-sm">{item.note}</p></div><div className="flex gap-2"><Button size="sm" disabled={!!busyId || item.requestedBy?.id === user?.id} loading={busyId === item.id} onClick={() => decide(item, "APPROVE")}>Approve</Button><Button size="sm" variant="outline" disabled={!!busyId || item.requestedBy?.id === user?.id} onClick={() => decide(item, "REJECT")}>Reject</Button></div></div>
    </li>)}</ul>}
  </section>;
}
