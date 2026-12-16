"use client";
import { useState, type FormEvent } from "react";
import { ArrowUpRight, CreditCard, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Checkout = { id: string; reference: string; checkoutUrl: string; status: string; amountKobo: number; expiresAt: string };
export function KorapayDepositForm() {
  const [amount, setAmount] = useState("5000");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const naira = Number(amount);
    if (!Number.isSafeInteger(naira) || naira <= 0) { setError("Enter a positive whole-naira amount."); setBusy(false); return; }
    try {
      const result = await api<Checkout>("/api/financial/deposits", { method: "POST", body: { amountKobo: naira * 100 }, headers: { "Idempotency-Key": crypto.randomUUID() } });
      setNotice(`Checkout created for ₦${naira.toLocaleString("en-NG")}. Redirecting to Korapay…`);
      window.location.assign(result.checkoutUrl);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not start payment. Try again."); setBusy(false); }
  }
  return <Card className="space-y-4 p-4">
    <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-pale text-brand-link"><CreditCard className="h-5 w-5" aria-hidden /></span><div><p className="text-title font-semibold">Fund your wallet</p><p className="text-small text-muted-foreground">Pay securely by card, bank transfer or Pay with Bank through Korapay.</p></div></div>
    <form className="space-y-3" onSubmit={submit}>
      <label className="block text-sm font-medium" htmlFor="deposit-amount">Amount (NGN)</label>
      <div className="flex items-center gap-2 rounded-xl border px-3"><span className="text-muted-foreground">₦</span><input id="deposit-amount" inputMode="numeric" pattern="[0-9]*" min="1" step="1" required value={amount} onChange={e => setAmount(e.target.value)} className="min-w-0 flex-1 bg-transparent py-3 outline-none" aria-describedby="deposit-hint" /></div>
      <p id="deposit-hint" className="text-xs text-muted-foreground">Enter a whole-naira amount. Your wallet is credited only after Korapay independently confirms payment.</p>
      {error && <Alert tone="error">{error}</Alert>}{notice && <Alert tone="info">{notice}</Alert>}
      <Button type="submit" block disabled={busy}>{busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Starting secure checkout…</> : <>Continue to secure payment <ArrowUpRight className="h-4 w-4" aria-hidden /></>}</Button>
    </form>
  </Card>;
}
