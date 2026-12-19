"use client";
import * as React from "react";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { Chips, Pager, TableWrap, useRun } from "@/components/admin/kit";
import { createPricingRule, getIntegrations, getPricingRules, getSettings, getSettingsHistory, saveSettings, updatePricingRule, type R } from "@/lib/admin-api";
import { errorMessage, useApi } from "@/lib/use-api";
import { inputToSetting, settingToInput, settingUnitLabel, type SettingUnit } from "@/lib/admin-rules";
import { formatDateTime, humanize, platformLabel, PLATFORM_KEYS } from "@/lib/format";
import { formatNaira, parseNairaToKobo } from "@/lib/money";
import { api } from "@/lib/api";

function Platform() {
  const state = useApi<{ settings: R[]; note: string }>(s => getSettings(s));
  const history = useApi(s => getSettingsHistory(1, s));
  const { toast } = useToast();
  const [vals, setVals] = React.useState<Record<string, string>>({}); const [reason, setReason] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null); const [busy, setBusy] = React.useState(false);
  const reset = React.useCallback((list: R[]) => setVals(Object.fromEntries(list.map(s => [s.key, settingToInput(s.unit, s.value)]))), []);
  React.useEffect(() => { if (state.data) reset(state.data.settings); }, [state.data, reset]);
  if (state.data === null) return state.loading ? <Skeleton className="h-64 w-full rounded-card" /> : <ErrorState message={state.error?.message} onRetry={state.reload} />;
  const defs = state.data.settings;
  const changed = defs.filter(d => vals[d.key] !== undefined && vals[d.key] !== settingToInput(d.unit, d.value));
  const save = async () => {
    const values: Record<string, number | null> = {};
    for (const d of changed) { const n = inputToSetting(d.unit as SettingUnit, vals[d.key]); if (n === null) return setErr(`${d.label}: enter a valid number.`); values[d.key] = n; }
    setBusy(true); setErr(null);
    try { const r = await saveSettings(values, reason); state.setData(r); reset(r.settings); setReason(""); history.reload(); toast({ kind: "success", title: "Settings saved", message: r.note }); }
    catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (<div className="space-y-4">
    <Alert tone="info">{state.data.note}</Alert>
    <Card><CardContent className="space-y-4">
      {defs.map(d => (<div key={d.key} className="grid gap-2 sm:grid-cols-[1fr_180px] sm:items-center">
        <div><p className="font-semibold">{d.label} {d.isOverridden && <Badge tone="info" className="ml-1">Changed</Badge>}</p><p className="text-small text-muted-foreground">{d.description} Default {settingToInput(d.unit, d.defaultValue)} {settingUnitLabel(d.unit)}.</p></div>
        <div className="flex items-center gap-2"><Input aria-label={d.label} inputMode="decimal" value={vals[d.key] ?? ""} onChange={e => setVals(v => ({ ...v, [d.key]: e.target.value }))} /><span className="w-10 text-small text-muted-foreground">{settingUnitLabel(d.unit)}</span></div></div>))}
      <Field id="why" label="Reason for the change (optional, kept in the log)"><Input id="why" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} /></Field>
      {err && <Alert tone="error">{err}</Alert>}
      <div className="flex justify-end gap-2"><Button variant="outline" disabled={!changed.length || busy} onClick={() => reset(defs)}>Undo edits</Button><Button disabled={!changed.length} loading={busy} onClick={save}>Save {changed.length ? `${changed.length} change${changed.length > 1 ? "s" : ""}` : ""}</Button></div>
    </CardContent></Card>
    <div><h3 className="mb-2 text-title font-semibold">Change history</h3>
      {history.data === null ? (history.loading ? <Skeleton className="h-20 w-full" /> : <ErrorState message={history.error?.message} onRetry={history.reload} />) : history.data.items.length === 0 ? <p className="text-body text-muted-foreground">No changes yet.</p> : (
        <ul className="space-y-1.5">{history.data.items.map(h => (<li key={h.id} className="rounded-card border border-border bg-card px-3 py-2 text-small"><div className="flex justify-between gap-2"><span className="font-medium">{Object.entries(h.details?.changes ?? {}).map(([k, v]) => `${humanize(k)}: ${(v as R).from} → ${(v as R).to}`).join(" · ")}</span><span className="shrink-0 text-muted-foreground">{formatDateTime(h.createdAt)}</span></div>{h.details?.reason && <p className="text-muted-foreground">{h.details.reason}</p>}</li>))}</ul>)}</div>
  </div>);
}

type Rule = { platform: string; engagementType: string; price: string; reward: string; min: string; max: string; isActive: boolean };
const blank: Rule = { platform: "INSTAGRAM", engagementType: "", price: "", reward: "", min: "10", max: "100000", isActive: true };

function Pricing() {
  const state = useApi<{ items: R[] }>(s => getPricingRules(s));
  const { run } = useRun(); const { toast } = useToast();
  const [edit, setEdit] = React.useState<{ rule: R | null } | null>(null);
  const [f, setF] = React.useState<Rule>(blank); const [err, setErr] = React.useState<string | null>(null); const [busy, setBusy] = React.useState(false);
  const openEdit = (rule: R | null) => { setErr(null); setF(rule ? { platform: rule.platform, engagementType: rule.engagementType, price: String(rule.unitPriceKobo / 100), reward: String(rule.earnerRewardKobo / 100), min: String(rule.minQuantity), max: String(rule.maxQuantity), isActive: rule.isActive } : blank); setEdit({ rule }); };
  const save = async () => {
    const price = parseNairaToKobo(f.price), reward = parseNairaToKobo(f.reward), min = Number(f.min), max = Number(f.max);
    if (price === null || price < 1) return setErr("Enter the advertiser price in naira.");
    if (reward === null || reward < 0) return setErr("Enter the earner reward in naira.");
    if (reward > price) return setErr("The earner reward cannot be more than the advertiser price.");
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || min > max) return setErr("Minimum and maximum quantity must be whole numbers, with minimum no more than maximum.");
    setBusy(true); setErr(null);
    try {
      const nums = { unitPriceKobo: price, earnerRewardKobo: reward, minQuantity: min, maxQuantity: max, isActive: f.isActive };
      if (edit?.rule) await updatePricingRule(edit.rule.id, nums); else await createPricingRule({ platform: f.platform, engagementType: f.engagementType.trim(), ...nums });
      toast({ kind: "success", title: "Price saved", message: "It applies to new campaigns. Existing campaigns keep their price." }); setEdit(null); state.reload();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (<div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><Alert tone="info" className="flex-1">What advertisers pay and what earners get for each engagement. New prices must cover earner rewards and both referral commissions.</Alert><Button onClick={() => openEdit(null)}><Plus className="h-4 w-4" />New price</Button></div>
    {state.data === null ? (state.loading ? <Skeleton className="h-48 w-full rounded-card" /> : <ErrorState message={state.error?.message} onRetry={state.reload} />) : state.data.items.length === 0 ? <EmptyState title="No prices yet" message="Advertisers cannot create campaigns until at least one price exists." /> : (
      <TableWrap><Table><THead><tr><TH>Engagement</TH><TH className="text-right">Advertiser pays</TH><TH className="text-right">Earner gets</TH><TH className="text-right">Gross before referral commissions</TH><TH>Quantity</TH><TH>Status</TH><TH /></tr></THead>
        <TBody>{state.data.items.map(r => (<TR key={r.id}><TD className="font-semibold">{platformLabel(r.platform)} · {humanize(r.engagementType)}</TD>
          <TD className="text-right tabular-nums">{formatNaira(r.unitPriceKobo)}</TD><TD className="text-right tabular-nums">{formatNaira(r.earnerRewardKobo)}</TD><TD className="text-right tabular-nums">{formatNaira(r.unitPriceKobo - r.earnerRewardKobo)}</TD>
          <TD className="text-small text-muted-foreground">{r.minQuantity.toLocaleString("en-NG")}–{r.maxQuantity.toLocaleString("en-NG")}</TD><TD>{r.isActive ? <Badge tone="success">On sale</Badge> : <Badge tone="neutral">Off</Badge>}</TD>
          <TD><div className="flex gap-1.5"><Button size="sm" variant="outline" onClick={() => openEdit(r)}>Edit</Button><Button size="sm" variant="outline" onClick={() => run(r.id, () => updatePricingRule(r.id, { isActive: !r.isActive }), r.isActive ? "Price turned off" : "Price turned on", state.reload)}>{r.isActive ? "Turn off" : "Turn on"}</Button></div></TD></TR>))}</TBody></Table></TableWrap>)}
    <Dialog open={!!edit} onOpenChange={o => !o && !busy && setEdit(null)}><DialogContent variant="drawer" title={edit?.rule ? "Edit price" : "New price"} description="Amounts are in naira."><div className="space-y-3">
      {!edit?.rule && <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="pp" label="Platform"><Select id="pp" value={f.platform} onChange={e => setF({ ...f, platform: e.target.value })}>{PLATFORM_KEYS.map(p => <option key={p} value={p}>{platformLabel(p)}</option>)}</Select></Field>
        <Field id="pe" label="Engagement" hint="e.g. likes"><Input id="pe" value={f.engagementType} onChange={e => setF({ ...f, engagementType: e.target.value })} /></Field></div>}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="pr" label="Advertiser pays (₦)"><Input id="pr" inputMode="decimal" value={f.price} onChange={e => setF({ ...f, price: e.target.value })} /></Field><Field id="pw" label="Earner gets (₦)"><Input id="pw" inputMode="decimal" value={f.reward} onChange={e => setF({ ...f, reward: e.target.value })} /></Field></div>
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="pm" label="Minimum quantity"><Input id="pm" inputMode="numeric" value={f.min} onChange={e => setF({ ...f, min: e.target.value })} /></Field><Field id="px" label="Maximum quantity"><Input id="px" inputMode="numeric" value={f.max} onChange={e => setF({ ...f, max: e.target.value })} /></Field></div>
      <label className="flex items-center gap-2 text-body"><input type="checkbox" checked={f.isActive} onChange={e => setF({ ...f, isActive: e.target.checked })} />On sale</label>
      {err && <Alert tone="error">{err}</Alert>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEdit(null)} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></div></div></DialogContent></Dialog>
  </div>);
}

function Integrations() {
  const state = useApi<{ items: R[]; support: R[] }>(s => getIntegrations(s), []);
  if (state.data === null) return state.loading ? <Skeleton className="h-64 w-full rounded-card" /> : <ErrorState message={state.error?.message} onRetry={state.reload} />;
  const tone = (st: string) => (st === "live" ? "success" : st === "off" ? "neutral" : "warning") as "success" | "neutral" | "warning";
  const word = (st: string) => (st === "live" ? "Connected" : st === "off" ? "Not connected" : st === "local" ? "On this server" : "Development only");
  return (<div className="space-y-4">
    <Alert tone="info" title="Read-only status">Outside services are switched on in the backend .env file, never from this screen, so no secret is ever shown or stored here.</Alert>
    <ul className="space-y-2">{state.data.items.map(i => (<li key={i.key} className="rounded-card border border-border p-3.5"><div className="flex items-center justify-between gap-2"><p className="text-title font-semibold">{i.label}</p><Badge tone={tone(i.state)}>{word(i.state)}</Badge></div><p className="mt-1 text-small text-muted-foreground">{i.note}</p></li>))}</ul>
    <div><p className="mb-2 text-title font-semibold">Support channels shown to users</p><ul className="space-y-1.5">{state.data.support.map(c => (<li key={c.key} className="flex items-center justify-between rounded-card border border-border px-3.5 py-2.5 text-body"><span>{c.label}</span><Badge tone={c.configured ? "success" : "neutral"}>{c.configured ? "Set" : "Not set"}</Badge></li>))}</ul><p className="mt-1.5 text-meta text-muted-foreground">Set SUPPORT_EMAIL, SUPPORT_WHATSAPP, SUPPORT_TELEGRAM and SUPPORT_HOURS in the backend .env.</p></div>
  </div>);
}


function AdminSecurity() {
  const [status, setStatus] = React.useState<{ enabled: boolean; remainingBackupCodes: number } | null>(null);
  const [secret, setSecret] = React.useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = React.useState<string[]>([]);
  const [code, setCode] = React.useState("");
  const [reauthPassword, setReauthPassword] = React.useState("");
  const [rotateCode, setRotateCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => { try { setStatus(await api<{ enabled: boolean; remainingBackupCodes: number }>("/api/auth/admin/2fa/status")); } catch (e) { setError(errorMessage(e)); } }, []);
  React.useEffect(() => { void load(); }, [load]);
  const begin = async () => { setBusy(true); setError(null); try { setSecret(await api<{ secret: string; uri: string }>("/api/auth/admin/2fa/enroll", { method: "POST" })); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } };
  const confirm = async () => { setBusy(true); setError(null); try { const result = await api<{ backupCodes: string[] }>("/api/auth/admin/2fa/confirm", { method: "POST", body: { code } }); setCodes(result.backupCodes); setSecret(null); setCode(""); await load(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } };
  const rotate = async () => { setBusy(true); setError(null); try { const result = await api<{ backupCodes: string[] }>("/api/auth/admin/2fa/backup-codes", { method: "POST", body: { currentPassword: reauthPassword, code: rotateCode } }); setCodes(result.backupCodes); setReauthPassword(""); setRotateCode(""); await load(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } };
  return <Card><CardContent className="space-y-3">
    <div><h3 className="font-semibold">Administrator two-factor authentication</h3><p className="text-small text-muted-foreground">Protect administrator sign-ins with an authenticator app and one-time backup codes.</p></div>
    {status && <Alert tone={status.enabled ? "success" : "warning"}>{status.enabled ? `Enabled · ${status.remainingBackupCodes} unused backup codes remaining.` : "Not enabled. Enrol this administrator to unlock the rest of the admin controls."}</Alert>}
    {!status?.enabled && !secret && <Button onClick={begin} loading={busy}>Set up authenticator</Button>}
    {status?.enabled && <div className="space-y-3 rounded-card border border-border p-3"><p className="text-small font-semibold">Regenerate backup codes</p><Field id="backup-reauth-password" label="Current password"><Input id="backup-reauth-password" type="password" autoComplete="current-password" value={reauthPassword} onChange={e => setReauthPassword(e.target.value)} /></Field><Field id="backup-reauth-code" label="Authenticator or unused backup code"><Input id="backup-reauth-code" value={rotateCode} onChange={e => setRotateCode(e.target.value)} /></Field><Button variant="outline" onClick={rotate} loading={busy} disabled={!reauthPassword || rotateCode.length < 6}>Regenerate backup codes</Button></div>}
    {secret && <div className="space-y-3 rounded-card border border-border p-3"><p className="text-small">Add this secret manually in your authenticator app:</p><p className="break-all font-mono text-small">{secret.secret}</p><p className="break-all text-meta text-muted-foreground">{secret.uri}</p><Field id="admin-totp-confirm" label="6-digit authenticator code"><Input id="admin-totp-confirm" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} /></Field><Button onClick={confirm} loading={busy} disabled={code.length < 6}>Confirm and enable</Button></div>}
    {codes.length > 0 && <div className="space-y-2 rounded-card border border-border p-3"><Alert tone="warning">Save these backup codes somewhere secure. They are shown only once.</Alert><div className="grid grid-cols-2 gap-2 font-mono text-small">{codes.map(c => <p key={c}>{c}</p>)}</div><Button variant="outline" onClick={() => navigator.clipboard?.writeText(codes.join("\n"))}>Copy backup codes</Button></div>}
    {error && <Alert tone="error">{error}</Alert>}
  </CardContent></Card>;
}

export default function Settings() {
  // Bootstrap: an administrator without TOTP lands directly on the enrollment panel.
  const [tab, setTab] = React.useState("security");
  React.useEffect(() => { void api<{ enabled: boolean }>("/api/auth/admin/2fa/status").then(status => { if (status.enabled) setTab("platform"); }).catch(() => setTab("security")); }, []);
  return (<div className="space-y-4"><PageHeader title="Settings" description="Withdrawal rules, deposit holds, referral commissions, bank/password cooldowns, and campaign pricing." />
    <Chips value={tab} onChange={setTab} options={[{ value: "platform", label: "Platform rules" }, { value: "pricing", label: "Prices & rewards" }, { value: "integrations", label: "Connections" }, { value: "security", label: "Admin security" }]} />{tab === "platform" ? <Platform /> : tab === "pricing" ? <Pricing /> : tab === "integrations" ? <Integrations /> : <AdminSecurity />}</div>);
}
