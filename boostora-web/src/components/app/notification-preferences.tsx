"use client";
import * as React from "react";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";

type Preferences = { inAppEnabled: boolean; emailEnabled: boolean; securityEmail: boolean; walletEmail: boolean; campaignEmail: boolean; supportEmail: boolean; taskEmail: boolean };
const defaults: Preferences = { inAppEnabled: true, emailEnabled: true, securityEmail: true, walletEmail: true, campaignEmail: true, supportEmail: true, taskEmail: true };
const fields: { key: keyof Preferences; label: string; detail: string }[] = [
  { key: "inAppEnabled", label: "In-app notifications", detail: "Show updates in your Boostora notification centre." },
  { key: "emailEnabled", label: "Email notifications", detail: "Allow non-essential account emails." },
  { key: "securityEmail", label: "Security and account", detail: "Sign-ins, password changes and account status." },
  { key: "walletEmail", label: "Wallet and withdrawals", detail: "Deposits, withdrawal progress and wallet activity." },
  { key: "campaignEmail", label: "Campaign updates", detail: "Campaign approval, progress, refunds and changes." },
  { key: "supportEmail", label: "Support updates", detail: "Ticket replies and support status changes." },
  { key: "taskEmail", label: "Task updates", detail: "Task submission and review notifications." },
];
export function NotificationPreferences() {
  const [value, setValue] = React.useState<Preferences>(defaults); const [loading, setLoading] = React.useState(true); const [saving, setSaving] = React.useState(false); const { toast } = useToast();
  React.useEffect(() => { let active = true; api<Preferences>("/api/notifications/preferences").then(v => { if (active) setValue(v); }).catch(e => toast({ kind: "error", title: "Preferences unavailable", message: e.message })).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [toast]);
  async function save() { setSaving(true); try { const saved = await api<Preferences>("/api/notifications/preferences", { method: "PUT", body: value }); setValue(saved); toast({ kind: "success", title: "Preferences saved" }); } catch (e) { toast({ kind: "error", title: "Could not save preferences", message: (e as Error).message }); } finally { setSaving(false); } }
  return <section className="space-y-3 rounded-card border border-border bg-card p-4"><div><h2 className="font-semibold">Notification preferences</h2><p className="text-small text-muted-foreground">Choose which updates Boostora sends. Essential security messages may still be sent where required.</p></div>{fields.map(f => <label key={f.key} className="flex items-start justify-between gap-4 border-t border-border pt-3"><span><span className="block text-small font-semibold">{f.label}</span><span className="block text-meta text-muted-foreground">{f.detail}</span></span><input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-700" checked={value[f.key]} disabled={loading || saving} onChange={e => setValue(v => ({ ...v, [f.key]: e.target.checked }))} /></label>)}<div className="flex justify-end"><Button size="sm" loading={saving} disabled={loading} onClick={save}>Save preferences</Button></div></section>;
}
