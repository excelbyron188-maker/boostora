"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { ScreenHeader } from "@/components/earner/screen-header";
import { ListSkeleton } from "@/components/earner/loadable";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { createCampaign, getPricing, getQuote, type Quote } from "@/lib/advertiser-api";
import { checkCreateForm, parseQuantity, type CreateErrors } from "@/lib/advertiser-rules";
import { newIdempotencyKey } from "@/lib/earner-rules";
import { humanize, platformLabel } from "@/lib/format";
import { formatNaira } from "@/lib/money";
import { ApiError } from "@/lib/api";
import { errorMessage, useApi } from "@/lib/use-api";

const EMPTY = { platform: "", engagementType: "", quantity: "", title: "", targetUrl: "" };

export default function CreateCampaignPage() {
  const router = useRouter();
  const { toast } = useToast();
  const pricing = useApi(s => getPricing(s), []);
  const [f, setF] = React.useState(EMPTY);
  const [instructions, setInstructions] = React.useState("");
  const [errors, setErrors] = React.useState<CreateErrors>({});
  const [step, setStep] = React.useState<"form" | "review">("form");
  const [quote, setQuote] = React.useState<Quote | null>(null);
  const [quoteError, setQuoteError] = React.useState<string | null>(null);
  const [quoting, setQuoting] = React.useState(false);
  const [busy, setBusy] = React.useState<"pay" | "draft" | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const keyRef = React.useRef<string | null>(null); // one key per attempt, so a double tap or retry cannot charge twice

  const items = pricing.data?.items ?? [];
  const platforms = Array.from(new Set(items.map(i => i.platform)));
  const types = items.filter(i => i.platform === f.platform);
  const rule = items.find(i => i.platform === f.platform && i.engagementType === f.engagementType) ?? null;
  const limits = rule ? { min: rule.minQuantity, max: rule.maxQuantity } : null;
  const qty = parseQuantity(f.quantity, limits?.min ?? 1, limits?.max ?? 1_000_000);

  function set<K extends keyof typeof EMPTY>(k: K, v: string) {
    setF(p => ({ ...p, [k]: v, ...(k === "platform" ? { engagementType: "" } : {}) }));
    setErrors(e => ({ ...e, [k]: undefined })); setFormError(null); keyRef.current = null;
  }

  // The price summary comes from the server (it is never calculated here). Refreshed shortly after the person stops typing.
  React.useEffect(() => {
    setQuote(null); setQuoteError(null);
    if (!rule || qty === null) return;
    const ctrl = new AbortController();
    setQuoting(true);
    const t = setTimeout(() => {
      getQuote({ platform: f.platform, engagementType: f.engagementType, quantity: qty }, ctrl.signal)
        .then(q => { setQuote(q); setQuoting(false); })
        .catch(e => { if (ctrl.signal.aborted || (e as Error).name === "AbortError") return; setQuoteError(errorMessage(e)); setQuoting(false); });
    }, 400);
    return () => { clearTimeout(t); ctrl.abort(); setQuoting(false); };
  }, [f.platform, f.engagementType, qty, rule]);

  function review(e: React.FormEvent) {
    e.preventDefault();
    const errs = checkCreateForm(f, limits);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setStep("review");
  }

  async function send(saveAsDraft: boolean) {
    if (qty === null) return;
    setBusy(saveAsDraft ? "draft" : "pay"); setFormError(null);
    keyRef.current ??= newIdempotencyKey();
    try {
      const c = await createCampaign({ platform: f.platform, engagementType: f.engagementType, quantity: qty, title: f.title.trim(), targetUrl: f.targetUrl.trim(), instructions: instructions.trim() || undefined, saveAsDraft }, keyRef.current);
      toast({ kind: "success", title: saveAsDraft ? "Draft saved" : "Campaign submitted", message: saveAsDraft ? "It has not been paid for yet." : "It will go live once it is approved." });
      router.replace(`/advertiser/campaigns/${c.id}`);
    } catch (e) {
      setStep("form");
      if (e instanceof ApiError && e.fieldErrors) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]])) as CreateErrors);
      setFormError(errorMessage(e));
      setBusy(null);
    }
  }

  if (pricing.data === null) return (
    <div className="space-y-4"><ScreenHeader title="New campaign" backHref="/advertiser/campaigns" />
      {pricing.loading ? <ListSkeleton rows={4} height="h-14" /> : <ErrorState title="Could not load prices" message={pricing.error?.message} onRetry={pricing.reload} />}</div>
  );
  if (items.length === 0) return <div className="space-y-4"><ScreenHeader title="New campaign" backHref="/advertiser/campaigns" /><Alert tone="warning">No engagement types are open for advertising right now. Please check back soon.</Alert></div>;

  if (step === "review" && qty !== null) {
    const ok = quote?.sufficientFunds === true;
    return (
      <div className="space-y-4">
        <ScreenHeader title="Review and pay" backHref="/advertiser/create" description="Check the details before your wallet is charged." />
        <Card className="space-y-3 p-4">
          <Row label="Campaign" value={f.title.trim()} />
          <Row label="Platform" value={platformLabel(f.platform)} />
          <Row label="Engagement" value={humanize(f.engagementType)} />
          <Row label="Quantity" value={qty.toLocaleString("en-NG")} />
          <Row label="Link" value={f.targetUrl.trim()} />
          {instructions.trim() && <Row label="Instructions" value={instructions.trim()} />}
        </Card>
        <Card className="space-y-2 p-4">
          {quote ? <>
            <Row label="Price each" value={formatNaira(quote.unitPriceKobo)} />
            <Row label="Total" value={formatNaira(quote.totalKobo)} strong />
            <Row label="Wallet balance" value={formatNaira(quote.availableBalanceKobo)} />
          </> : <p className="text-small text-muted-foreground">{quoteError ?? "Getting your price…"}</p>}
        </Card>
        {quote && !ok && <Alert tone="warning">Your wallet is short by {formatNaira(quote.shortfallKobo)}. <Link href="/advertiser/wallet" className="font-semibold underline">Add funds</Link> or save this as a draft and pay later.</Alert>}
        <p className="flex items-start gap-2 text-meta text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-link" aria-hidden />The total is calculated by Boostora when you submit and is held from your wallet. Your campaign goes live only after it has been approved; if it is rejected, the money returns to your wallet.</p>
        <div className="space-y-2.5">
          <Button block size="lg" loading={busy === "pay"} disabled={!ok || busy === "draft"} onClick={() => send(false)}>Pay {quote ? formatNaira(quote.totalKobo, { hideKobo: true }) : ""} and submit</Button>
          <Button block variant="outline" loading={busy === "draft"} disabled={busy === "pay"} onClick={() => send(true)}>Save as draft</Button>
          <Button block variant="ghost" disabled={busy !== null} onClick={() => setStep("form")}>Edit details</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={review} className="space-y-4" noValidate>
      <ScreenHeader title="New campaign" backHref="/advertiser/campaigns" />
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field id="c-platform" label="Platform" error={errors.platform}>
        <Select id="c-platform" value={f.platform} onChange={e => set("platform", e.target.value)} aria-invalid={!!errors.platform}>
          <option value="">Choose a platform</option>{platforms.map(p => <option key={p} value={p}>{platformLabel(p)}</option>)}
        </Select>
      </Field>
      <Field id="c-type" label="What do you want?" error={errors.engagementType}>
        <Select id="c-type" value={f.engagementType} onChange={e => set("engagementType", e.target.value)} disabled={!f.platform} aria-invalid={!!errors.engagementType}>
          <option value="">{f.platform ? "Choose engagement" : "Choose a platform first"}</option>{types.map(t => <option key={t.id} value={t.engagementType}>{humanize(t.engagementType)} — {formatNaira(t.unitPriceKobo, { hideKobo: true })} each</option>)}
        </Select>
      </Field>
      <Field id="c-qty" label="Quantity" error={errors.quantity} hint={limits ? `${limits.min.toLocaleString("en-NG")} to ${limits.max.toLocaleString("en-NG")}` : undefined}>
        <Input id="c-qty" inputMode="numeric" value={f.quantity} onChange={e => set("quantity", e.target.value)} placeholder="e.g. 100" aria-invalid={!!errors.quantity} />
      </Field>
      <Field id="c-title" label="Campaign name" error={errors.title} hint="Only you see this.">
        <Input id="c-title" value={f.title} maxLength={120} onChange={e => set("title", e.target.value)} aria-invalid={!!errors.title} />
      </Field>
      <Field id="c-url" label="Link to your post or account" error={errors.targetUrl}>
        <Input id="c-url" type="url" inputMode="url" autoCapitalize="none" value={f.targetUrl} onChange={e => set("targetUrl", e.target.value)} placeholder="https://" aria-invalid={!!errors.targetUrl} />
      </Field>
      <Field id="c-ins" label="Instructions for earners (optional)">
        <Textarea id="c-ins" value={instructions} maxLength={3000} onChange={e => { setInstructions(e.target.value); keyRef.current = null; }} placeholder="Anything earners should know, e.g. comment ideas." />
      </Field>

      <Card className="bg-brand-pale p-4" aria-live="polite">
        <p className="text-small text-muted-foreground">Estimated total</p>
        {quote ? <>
          <p className="text-amount font-bold tabular-nums text-brand-ink">{formatNaira(quote.totalKobo)}</p>
          <p className="text-meta text-muted-foreground">{qty?.toLocaleString("en-NG")} × {formatNaira(quote.unitPriceKobo)} · wallet {formatNaira(quote.availableBalanceKobo, { hideKobo: true })}</p>
          {!quote.sufficientFunds && <p className="mt-1 text-small font-semibold text-error">Short by {formatNaira(quote.shortfallKobo)} — you can still save a draft.</p>}
        </> : <p className="text-body text-muted-foreground">{quoting ? "Getting your price…" : quoteError ?? "Choose an engagement and quantity to see the price."}</p>}
      </Card>
      <Button type="submit" block size="lg">Review</Button>
    </form>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex items-start justify-between gap-4"><span className="text-small text-muted-foreground">{label}</span><span className={`min-w-0 break-words text-right ${strong ? "text-title font-bold" : "text-body font-medium"}`}>{value}</span></div>;
}
