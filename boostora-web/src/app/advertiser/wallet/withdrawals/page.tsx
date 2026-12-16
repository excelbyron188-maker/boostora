"use client";
import * as React from "react";
import Link from "next/link";
import { Landmark, Receipt } from "lucide-react";
import { ScreenHeader } from "@/components/earner/screen-header";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { StatusBadge } from "@/components/app/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/states";
import { Field, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/components/auth/session-provider";
import { getBankAccounts, getWalletSummary, getWithdrawals, requestWithdrawal, type Withdrawal } from "@/lib/earner-api";
import { checkWithdrawal, mask, newIdempotencyKey } from "@/lib/earner-rules";
import { formatDateTime } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { ApiError } from "@/lib/api";
import { errorMessage, useApi } from "@/lib/use-api";

const STATUS_NOTE: Record<string, string> = {
  PENDING: "Waiting for a Boostora admin to review it. The money is reserved.", APPROVED: "Approved and waiting for Korapay payout.", PROCESSING: "Korapay is processing the transfer. The reservation remains in place until verified.",
  PAID: "Paid to your bank account.", REJECTED: "Not approved. The money is back in your available balance.", FAILED: "The payout failed. The money is back in your available balance.",
};

export default function WithdrawalsPage() {
  const { toast } = useToast();
  const { user } = useSession();
  const wallet = useApi(s => getWalletSummary(s), []);
  const banks = useApi(s => getBankAccounts(s), []);
  const list = useApi(s => getWithdrawals(s), []);
  const [amount, setAmount] = React.useState("");
  const [bankId, setBankId] = React.useState("");
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState<Withdrawal | null>(null);
  const [confirming, setConfirming] = React.useState<{ amountKobo: number } | null>(null); // validated, waiting for "Yes, request it"
  const keyRef = React.useRef<{ sig: string; key: string } | null>(null); // same request retried = same key

  const accounts = banks.data?.items.filter(a => !!a.verifiedAt && a.nameMatchStatus !== "MISMATCH") ?? [];
  React.useEffect(() => { if (!bankId && accounts.length) setBankId((accounts.find(a => a.isDefault) ?? accounts[0]).id); }, [accounts, bankId]);

  const available = wallet.data?.withdrawableBalanceKobo ?? wallet.data?.availableBalanceKobo ?? 0;
  const min = wallet.data?.minWithdrawalKobo ?? 0;
  const restricted = user?.status === "RESTRICTED";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const check = checkWithdrawal({ amount, availableKobo: available, minKobo: min, bankAccountId: bankId });
    if (!check.ok) { setError(check.error); return; }
    setError(null);
    setConfirming({ amountKobo: check.amountKobo });
  }

  /** Runs only after the person confirms. The request, idempotency key and error handling are exactly as before. */
  async function send(amountKobo: number) {
    setBusy(true);
    const check = { amountKobo };
    const sig = `${check.amountKobo}:${bankId}`;
    if (keyRef.current?.sig !== sig) keyRef.current = { sig, key: newIdempotencyKey() };
    try {
      await requestWithdrawal({ amountKobo: check.amountKobo, bankAccountId: bankId, currentPassword }, keyRef.current.key);
      keyRef.current = null; setAmount(""); setCurrentPassword("");
      toast({ kind: "success", title: "Withdrawal requested", message: `${formatNaira(check.amountKobo, { hideKobo: true })} is set aside while it is reviewed.` });
      wallet.reload(); list.reload();
    } catch (err) {
      if (err instanceof ApiError && err.status > 0 && err.status < 500) keyRef.current = null; // a definite answer: next try is a new request
      setError(errorMessage(err)); wallet.reload();
    } finally { setBusy(false); setConfirming(null); }
  }

  return (
    <div className="space-y-5">
      <ScreenHeader title="Withdrawals" backHref="/advertiser/wallet" />

      <Card><CardContent>
        <p className="text-small text-muted-foreground">Available to withdraw</p>
        <p className="text-amount font-bold tabular-nums">{wallet.data ? formatNaira(available) : <Skeleton className="mt-1 h-8 w-36" />}</p>
        {wallet.data && min > 0 && <p className="text-meta text-muted-foreground">Minimum withdrawal {formatNaira(min, { hideKobo: true })}</p>}
      </CardContent></Card>

      {banks.data && accounts.length === 0 ? (
        <EmptyState icon={Landmark} title="Add a bank account first" message="Withdrawals are sent to a bank account saved on your profile." action={<Button asChild size="sm"><Link href="/advertiser/wallet/bank-accounts">Add bank account</Link></Button>} />
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4 rounded-card border border-border p-4">
          <h2 className="text-title font-semibold">Request a withdrawal</h2>
          {restricted && <Alert tone="warning">Withdrawals are paused while your account is under review.</Alert>}
          <Field id="amount" label="Amount (₦)" error={error ?? undefined}>
            <Input id="amount" inputMode="decimal" placeholder="0.00" value={amount} onChange={e => { setAmount(e.target.value); setError(null); }} aria-invalid={!!error} aria-describedby={error ? "amount-error" : undefined} disabled={restricted} />
          </Field>
          <div className="flex gap-2">
            {available > 0 && <button type="button" onClick={() => setAmount(String(Math.floor(available / 100)))} className="rounded-full border border-border px-3 py-1 text-small font-semibold hover:bg-subtle" disabled={restricted}>Withdraw all</button>}
          </div>
          <Field id="bank" label="Pay to">
            <Select id="bank" value={bankId} onChange={e => setBankId(e.target.value)} disabled={restricted || accounts.length === 0}>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.bankName} {mask(a.accountNumberLast4)} · {a.accountName}</option>)}
            </Select>
          </Field>
          <Button type="submit" block size="lg" loading={busy} disabled={restricted || !wallet.data}>Request withdrawal</Button>
          <p className="text-meta text-muted-foreground">A Boostora admin reviews every withdrawal before Korapay pays it to your verified bank account. Funds are reserved as soon as you submit.</p>
        </form>
      )}

      <section className="space-y-3">
        <h2 className="text-section font-bold">History</h2>
        <Loadable state={list} skeleton={<ListSkeleton rows={3} />}>
          {d => d.items.length === 0 ? <EmptyState icon={Receipt} title="No withdrawals yet" message="Your requests and their status will be listed here." /> : (
            <ul className="space-y-2.5">
              {d.items.map(w => (
                <li key={w.id}>
                  <button type="button" className="block w-full text-left" onClick={() => setOpen(w)}>
                    <Card className="flex items-center gap-3 p-3.5">
                      <div className="min-w-0 flex-1"><p className="text-title font-bold tabular-nums">{formatNaira(w.amountKobo, { hideKobo: true })}</p><p className="truncate text-meta text-muted-foreground">{w.bankAccount ? `${w.bankAccount.bankName} ${mask(w.bankAccount.accountNumberLast4)}` : "Bank account"} · {formatDateTime(w.createdAt)}</p></div>
                      <StatusBadge status={w.status} />
                    </Card>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Loadable>
      </section>

      <Dialog open={!!open} onOpenChange={o => !o && setOpen(null)}>
        {open && (
          <DialogContent variant="sheet" title="Withdrawal details">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between"><span className="text-amount font-bold tabular-nums">{formatNaira(open.amountKobo)}</span><StatusBadge status={open.status} /></div>
              <p className="text-small text-muted-foreground">{STATUS_NOTE[open.status] ?? ""}</p>
              {open.payoutFailureReason && <Alert tone="warning" title="Payout verification">{open.payoutFailureReason}</Alert>}
              {open.adminNote && <Alert tone={open.status === "REJECTED" || open.status === "FAILED" ? "error" : "info"} title="Note from Boostora">{open.adminNote}</Alert>}
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-small">
                <dt className="text-muted-foreground">Reference</dt><dd className="break-all text-right font-medium">{open.reference}</dd>
                <dt className="text-muted-foreground">Bank</dt><dd className="text-right font-medium">{open.bankAccount ? `${open.bankAccount.bankName} ${mask(open.bankAccount.accountNumberLast4)}` : "—"}</dd>
                <dt className="text-muted-foreground">Account name</dt><dd className="text-right font-medium">{open.bankAccount?.accountName ?? "—"}</dd>
                <dt className="text-muted-foreground">Fee</dt><dd className="text-right font-medium">{formatNaira(open.feeKobo)}</dd>
                <dt className="text-muted-foreground">Requested</dt><dd className="text-right font-medium">{formatDateTime(open.createdAt)}</dd>
                <dt className="text-muted-foreground">Reviewed</dt><dd className="text-right font-medium">{formatDateTime(open.reviewedAt)}</dd>
              </dl>
            </div>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDialog open={confirming !== null} onOpenChange={o => { if (!o && !busy) { setConfirming(null); setCurrentPassword(""); } }} loading={busy}
        title="Request this withdrawal?" description="Check the amount and the account. Funds are set aside as soon as you confirm, and an admin reviews the request before it is paid."
        confirmLabel="Yes, request it" confirmDisabled={!currentPassword} onConfirm={() => confirming && currentPassword && send(confirming.amountKobo)}>
        {confirming && (
          <dl className="space-y-2 rounded-card bg-subtle p-3.5 text-body">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Amount</dt><dd className="font-bold tabular-nums">{formatNaira(confirming.amountKobo, { hideKobo: true })}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Pay to</dt><dd className="min-w-0 truncate text-right font-semibold">{(() => { const a = accounts.find(x => x.id === bankId); return a ? `${a.bankName} ${mask(a.accountNumberLast4)}` : "Selected account"; })()}</dd></div>
            <Field id="withdraw-current-password" label="Current password" hint="Confirm your password to request this withdrawal.">
              <Input id="withdraw-current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required />
            </Field>
          </dl>
        )}
      </ConfirmDialog>
    </div>
  );
}
