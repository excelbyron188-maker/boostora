"use client";
import * as React from "react";
import { useBase } from "@/lib/area";
import { Laptop } from "lucide-react";
import { PasswordChecklist } from "@/components/auth/password-checklist";
import { PasswordInput } from "@/components/auth/password-input";
import { useSession } from "@/components/auth/session-provider";
import { ListSkeleton, Loadable } from "@/components/earner/loadable";
import { ScreenHeader } from "@/components/earner/screen-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { StatusBadge } from "@/components/app/status-badge";
import { changePassword, getLoginHistory } from "@/lib/earner-api";
import { deviceFromUserAgent, formatDateTime } from "@/lib/format";
import { validatePassword } from "@/lib/validation";
import { ApiError, api } from "@/lib/api";
import { errorMessage, useApi } from "@/lib/use-api";

export default function SecurityPage() {
  const base = useBase();
  const { user } = useSession();
  const { toast } = useToast();
  const history = useApi(s => getLoginHistory(s), []);
  const sessions = useApi<{ items: { id: string; createdAt: string; lastSeenAt: string | null; expiresAt: string; ipAddress: string | null; userAgent: string | null; isCurrent: boolean }[] }>(s => api<{ items: { id: string; createdAt: string; lastSeenAt: string | null; expiresAt: string; ipAddress: string | null; userAgent: string | null; isCurrent: boolean }[] }>("/api/auth/sessions", { signal: s }), []);
  const [revoking, setRevoking] = React.useState<string | null>(null);
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [errors, setErrors] = React.useState<{ current?: string; next?: string; confirm?: string }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    const needsSetup = !!user?.passwordSetupRequired;
    if (!needsSetup && !current) errs.current = "Enter your current password.";
    const pw = validatePassword(next); if (pw) errs.next = pw;
    else if (!needsSetup && next === current) errs.next = "Choose a password that is different from your current one.";
    if (confirm !== next) errs.confirm = "The passwords do not match.";
    setErrors(errs); setFormError(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await changePassword(user?.passwordSetupRequired ? undefined : current, next); // server rotates this device's HttpOnly session; other sessions are revoked
      setCurrent(""); setNext(""); setConfirm("");
      toast({ kind: "success", title: user?.passwordSetupRequired ? "Password set" : "Password changed", message: "Your other devices were signed out." });
      history.reload();
    } catch (err) {
      if (err instanceof ApiError && err.code === "WRONG_CURRENT_PASSWORD") setErrors({ current: err.message });
      else setFormError(errorMessage(err));
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <ScreenHeader title="Security" backHref={`${base}/profile`} />
      {user && (
        <div className="rounded-card border border-border p-4 text-small">
          <div className="flex items-center justify-between"><span className="text-muted-foreground">Account status</span><StatusBadge status={user.status} /></div>
          <div className="mt-2 flex items-center justify-between"><span className="text-muted-foreground">Email</span><span className="truncate pl-3 font-medium">{user.email}{user.emailVerifiedAt ? " ✓" : ""}</span></div>
        </div>
      )}

      <form onSubmit={submit} noValidate className="space-y-4 rounded-card border border-border p-4">
        <h2 className="text-title font-semibold">{user?.passwordSetupRequired ? "Set a password" : "Change password"}</h2>
        {user?.passwordSetupRequired && <p className="text-small text-muted-foreground">You signed up with Google. Create a Boostora password so you can also sign in with your email and password.</p>}
        {!user?.passwordSetupRequired && <Field id="pw-current" label="Current password" error={errors.current}><PasswordInput id="pw-current" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} aria-invalid={!!errors.current} /></Field>}
        <div>
          <Field id="pw-new" label="New password" error={errors.next}><PasswordInput id="pw-new" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} aria-invalid={!!errors.next} /></Field>
          <PasswordChecklist password={next} />
        </div>
        <Field id="pw-confirm" label="Confirm new password" error={errors.confirm}><PasswordInput id="pw-confirm" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} aria-invalid={!!errors.confirm} /></Field>
        {formError && <Alert tone="error">{formError}</Alert>}
        <Button type="submit" block size="lg" loading={busy}>{user?.passwordSetupRequired ? "Set password" : "Change password"}</Button>
        <p className="text-meta text-muted-foreground">Setting or changing your password signs out every other device.</p>
      </form>

      <section className="space-y-2.5">
        <h2 className="text-section font-bold">Active sessions</h2>
        <Loadable state={sessions} skeleton={<ListSkeleton rows={2} />}>
          {d => d.items.length === 0 ? <p className="text-small text-muted-foreground">No active sessions found.</p> : <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
            {d.items.map(item => <li key={item.id} className="flex items-center gap-3 p-3.5">
              <Laptop className="h-4 w-4 shrink-0 text-brand-link" aria-hidden />
              <div className="min-w-0 flex-1"><p className="truncate text-body font-semibold">{deviceFromUserAgent(item.userAgent)}{item.isCurrent ? " · this device" : ""}</p><p className="text-meta text-muted-foreground">Last active {item.lastSeenAt ? formatDateTime(item.lastSeenAt) : formatDateTime(item.createdAt)} · expires {formatDateTime(item.expiresAt)}</p></div>
              <Button size="sm" variant="outline" disabled={item.isCurrent || revoking === item.id} loading={revoking === item.id} onClick={async () => { setRevoking(item.id); try { await api(`/api/auth/sessions/${item.id}`, { method: "DELETE" }); sessions.reload(); toast({ kind: "success", title: "Session revoked" }); } catch (e) { toast({ kind: "error", title: "Could not revoke session", message: errorMessage(e) }); } finally { setRevoking(null); } }}>Revoke</Button>
            </li>)}
          </ul>}
        </Loadable>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-section font-bold">Recent sign-ins</h2>
        <Loadable state={history} skeleton={<ListSkeleton rows={3} height="h-14" />}>
          {d => d.items.length === 0 ? <p className="text-small text-muted-foreground">No sign-ins recorded yet.</p> : (
            <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
              {d.items.map((r, i) => (
                <li key={r.id} className="flex items-center gap-3 p-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-pale text-brand-link"><Laptop className="h-4 w-4" aria-hidden /></span>
                  <div className="min-w-0 flex-1"><p className="truncate text-body font-semibold">{deviceFromUserAgent(r.userAgent)}{i === 0 ? " · latest" : ""}</p><p className="truncate text-meta text-muted-foreground">{formatDateTime(r.createdAt)} · IP {r.ipAddress ?? "unknown"}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Loadable>
        <p className="text-meta text-muted-foreground">If you do not recognise a sign-in, change your password and contact support.</p>
      </section>
    </div>
  );
}
