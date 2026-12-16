"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/app/status-badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { formatNaira } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { getKorapayDeposits, reconcileKorapayDeposit, resolveKorapayDepositMismatch } from "@/lib/admin-api";
import { ReasonDialog } from "@/components/admin/kit";
import { useApi } from "@/lib/use-api";

export function KorapayDepositMonitor() {
  const [filter, setFilter] = useState("");
  const [working, setWorking] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [resolution, setResolution] = useState<{ id: string; action: "CREDIT_VERIFIED_AMOUNT" | "MARK_REFUND_AT_PROVIDER"; title: string } | null>(null);
  const state = useApi(s => getKorapayDeposits(filter || undefined, undefined, s), [filter]);
  async function reconcile(id: string) {
    setWorking(id); setMessage("");
    try { const result = await reconcileKorapayDeposit(id); setMessage(result.credited ? "Deposit verified and credited." : result.reconciled ? "Already credited; no duplicate ledger entry created." : `Not credited: ${result.reason ?? "provider has not confirmed payment"}.`); state.reload(); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Reconciliation failed."); }
    finally { setWorking(null); }
  }
  async function resolveMismatch(note: string) {
    if (!resolution) return;
    const currentPassword = window.prompt("Enter your current admin password to resolve this deposit:") || "";
    if (!currentPassword) return;
    setWorking(resolution.id); setMessage("");
    try { const result = await resolveKorapayDepositMismatch(resolution.id, resolution.action, note, currentPassword); setMessage(result.credited ? `Verified amount ${formatNaira(result.amountKobo)} credited.` : "Deposit marked for refund at Korapay; no wallet credit was made."); state.reload(); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Could not resolve deposit mismatch."); }
    finally { setWorking(null); setResolution(null); }
  }
  return <Card className="space-y-3 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Korapay deposits</h2><p className="text-small text-muted-foreground">Checkout intents, verified deposits and provider events.</p></div><select aria-label="Filter Korapay deposits" value={filter} onChange={e => setFilter(e.target.value)} className="rounded-lg border bg-background px-3 py-2 text-sm"><option value="">All statuses</option>{["INITIALIZING", "PENDING", "COMPLETED", "FAILED", "EXPIRED", "AMOUNT_MISMATCH"].map(v => <option key={v} value={v}>{v === "AMOUNT_MISMATCH" ? "Needs attention" : v}</option>)}</select></div>
    {message && <p role="status" className="text-sm">{message}</p>}
    {state.data === null ? <p className="text-small text-muted-foreground">{state.loading ? "Loading deposit intents…" : state.error?.message ?? "Could not load deposits."}</p> : state.data.items.length === 0 ? <EmptyState title="No Korapay deposit intents" /> : <div className="overflow-x-auto"><Table><THead><tr><TH>Created</TH><TH>Advertiser</TH><TH>Reference</TH><TH>Amount</TH><TH>Status</TH><TH>Action</TH></tr></THead><TBody>{state.data.items.map((d: any) => <TR key={d.id}><TD className="whitespace-nowrap">{formatDateTime(d.createdAt)}</TD><TD>@{d.user.username}<div className="text-meta text-muted-foreground">{d.user.email}</div></TD><TD className="max-w-[180px] truncate" title={d.reference}>{d.reference}</TD><TD className="text-right tabular-nums">{formatNaira(d.expectedAmountKobo)}</TD><TD><StatusBadge status={d.status} />{d.status === "AMOUNT_MISMATCH" && <div className="mt-1 text-xs text-amber-700">Provider verified: {d.verifiedAmountKobo == null ? "—" : formatNaira(d.verifiedAmountKobo)} ({d.mismatchDirection?.toLowerCase()})</div>}</TD><TD>{d.status === "AMOUNT_MISMATCH" ? <div className="flex flex-wrap gap-1"><Button size="sm" variant="soft" disabled={working !== null} onClick={() => setResolution({ id: d.id, action: "CREDIT_VERIFIED_AMOUNT", title: "Credit the freshly verified amount?" })}>Credit verified</Button><Button size="sm" variant="outline" disabled={working !== null} onClick={() => setResolution({ id: d.id, action: "MARK_REFUND_AT_PROVIDER", title: "Mark for refund at Korapay?" })}>Mark refund</Button></div> : d.status !== "COMPLETED" ? <Button size="sm" variant="soft" disabled={working !== null} onClick={() => reconcile(d.id)}>{working === d.id ? "Checking…" : "Verify"}</Button> : "—"}</TD></TR>)}</TBody></Table></div>}
    <p className="text-xs text-muted-foreground">Provider events captured: {state.data?.recentProviderEvents?.length ?? 0}. Reconciliation queries Korapay directly before any credit; it never trusts the browser redirect. Mismatched charges are held until an administrator resolves them.</p>
    <ReasonDialog open={!!resolution} onOpenChange={open => !open && setResolution(null)} title={resolution?.title ?? "Resolve deposit mismatch"} label="Admin note (at least 10 characters)" min={10} description="Credit verified amount performs a fresh Korapay verification and credits exactly that amount, without referral commission. Mark refund records that you will refund it in the Korapay dashboard." danger={resolution?.action === "MARK_REFUND_AT_PROVIDER"} confirmLabel={resolution?.action === "CREDIT_VERIFIED_AMOUNT" ? "Verify and credit" : "Mark refund"} onSubmit={resolveMismatch} />
  </Card>;
}
