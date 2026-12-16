"use client";
import * as React from "react";
import { KeyRound, Trash2 } from "lucide-react";
import { ScreenHeader } from "@/components/earner/screen-header";
import { CopyButton } from "@/components/earner/copy-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { createApiKey, listApiKeys, revokeApiKey, type ApiKeyInfo } from "@/lib/advertiser-api";
import { errorMessage, useApi } from "@/lib/use-api";
import { formatDateTime } from "@/lib/format";

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.your-domain.com").replace(/\/$/, "");
const API_V1 = `${BASE}/api/v1`;
const ENDPOINTS: [string, string, string][] = [
  ["GET", "/balance", "Your available balance (kobo)"],
  ["GET", "/service/list", "Services you can order, with prices"],
  ["POST", "/create/post", "Create an order: platform, engagementType, quantity, title, targetUrl"],
  ["GET", "/order/list", "Your orders (status, platform, page, limit)"],
  ["GET", "/get/order?id=…", "One order with progress"],
  ["GET", "/search/order?q=…", "Search orders by title, link or id"],
  ["POST", "/update/order", "Body: id, action = PAUSE, RESUME, CANCEL or STOP"],
  ["POST", "/increase/audience", "Body: id, additionalQuantity"],
];

function CreateKey({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [secret, setSecret] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setName(""); setPassword(""); setErr(null); setSecret(null); } }, [open]);
  const submit = async () => {
    if (name.trim().length < 2) return setErr("Give the key a name (at least 2 characters), for example “My store”.");
    if (!password) return setErr("Enter your password to confirm.");
    setBusy(true); setErr(null);
    try { const k = await createApiKey({ name: name.trim(), password }); setSecret(k.key); setPassword(""); onCreated(); }
    catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent title={secret ? "Your new API key" : "Create an API key"} description={secret ? undefined : "A key can place orders that spend your wallet balance. Keep it secret."}>
        {secret ? (
          <div className="space-y-3">
            <Alert tone="warning" title="Copy it now">This is the only time the key is shown. If you lose it, revoke it and create a new one.</Alert>
            <p className="break-all rounded-xl bg-subtle p-3 font-mono text-small" data-testid="new-key">{secret}</p>
            <div className="flex justify-end gap-2"><CopyButton text={secret} label="Copy key" /><Button onClick={onClose}>Done</Button></div>
          </div>
        ) : (
          <div className="space-y-3">
            <Field id="key-name" label="Key name" hint="So you can tell your keys apart."><Input id="key-name" value={name} maxLength={40} onChange={e => setName(e.target.value)} /></Field>
            <Field id="key-pass" label="Your password" hint="Asked again because a key can spend your balance."><Input id="key-pass" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
            {err && <Alert tone="error">{err}</Alert>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={submit} loading={busy}>Create key</Button></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function ApiAccessPage() {
  const { toast } = useToast();
  const keys = useApi(s => listApiKeys(s), []);
  const [creating, setCreating] = React.useState(false);
  const [revoking, setRevoking] = React.useState<ApiKeyInfo | null>(null);
  const [busy, setBusy] = React.useState(false);
  const active = (keys.data?.items ?? []).filter(k => !k.revokedAt);
  const revoked = (keys.data?.items ?? []).filter(k => k.revokedAt);
  const revoke = async () => {
    if (!revoking) return;
    setBusy(true);
    try { await revokeApiKey(revoking.id); toast({ kind: "success", title: "Key revoked", message: "It can no longer be used." }); setRevoking(null); keys.reload(); }
    catch (e) { toast({ kind: "error", title: "Could not revoke", message: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-5">
      <ScreenHeader title="API access" backHref="/advertiser/profile" description="Place and manage orders from your own software." />
      <section className="space-y-2" aria-labelledby="keys-h">
        <div className="flex items-center justify-between"><h2 id="keys-h" className="text-title font-semibold">Your keys</h2><Button size="sm" onClick={() => setCreating(true)} disabled={!!keys.data && active.length >= keys.data.maxActive}><KeyRound className="h-4 w-4" aria-hidden />New key</Button></div>
        {keys.data === null && keys.loading ? <Skeleton className="h-24 w-full rounded-card" />
          : keys.data === null ? <ErrorState message={keys.error?.message} onRetry={keys.reload} />
          : active.length === 0 ? <Card><CardContent><p className="text-small text-muted-foreground">You have no active keys. Create one to start using the API.</p></CardContent></Card>
          : <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">{active.map(k => (
              <li key={k.id} className="flex items-center gap-3 p-3.5">
                <span className="min-w-0 flex-1"><span className="block truncate text-body font-semibold">{k.name}</span><span className="block text-small text-muted-foreground"><span className="font-mono">{k.prefix}…</span> · created {formatDateTime(k.createdAt)} · {k.lastUsedAt ? `last used ${formatDateTime(k.lastUsedAt)}` : "never used"}</span></span>
                <Button variant="outline" size="sm" onClick={() => setRevoking(k)} aria-label={`Revoke ${k.name}`}><Trash2 className="h-4 w-4" aria-hidden />Revoke</Button>
              </li>))}</ul>}
        {revoked.length > 0 && <p className="text-meta text-muted-foreground">{revoked.length} revoked key{revoked.length === 1 ? "" : "s"} no longer work.</p>}
      </section>
      <section className="space-y-2" aria-labelledby="docs-h">
        <h2 id="docs-h" className="text-title font-semibold">Using the API</h2>
        <Card><CardContent className="space-y-3">
          <p className="text-small text-muted-foreground">Send your key in the <span className="font-mono">Authorization</span> header. Amounts are in kobo (100 kobo = ₦1). Orders use your wallet and follow the same rules as the website: server-side pricing, admin approval, and refunds. Add an <span className="font-mono">Idempotency-Key</span> header to <span className="font-mono">create/post</span> so a retry never charges twice. Limit: 120 requests a minute per key.</p>
          <pre className="overflow-x-auto rounded-xl bg-subtle p-3 text-meta"><code>{`curl ${API_V1}/balance \\\n  -H "Authorization: Bearer YOUR_KEY"`}</code></pre>
          <ul className="space-y-1.5">{ENDPOINTS.map(([m, p, d]) => <li key={m + p} className="text-small"><span className="mr-1.5 rounded bg-brand-pale px-1.5 py-0.5 font-mono text-meta font-bold text-brand-ink">{m}</span><span className="font-mono">/api/v1{p}</span><span className="block text-muted-foreground">{d}</span></li>)}</ul>
          <p className="text-meta text-muted-foreground">Responses look like {"{ success, message, data }"}; on failure {"{ success: false, message, code }"}. Keep keys on your server, never in a website or app that others can open.</p>
        </CardContent></Card>
      </section>
      <CreateKey open={creating} onClose={() => setCreating(false)} onCreated={keys.reload} />
      <Dialog open={!!revoking} onOpenChange={o => { if (!o && !busy) setRevoking(null); }}>
        <DialogContent title={`Revoke “${revoking?.name ?? ""}”?`} description="Anything using this key will stop working straight away. This cannot be undone.">
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setRevoking(null)} disabled={busy}>Keep it</Button><Button onClick={revoke} loading={busy}>Revoke key</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
