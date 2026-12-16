"use client";
import Link from "next/link";
import * as React from "react";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Loadable } from "@/components/earner/loadable";
import { Kv, ReasonDialog, Section, useRun } from "@/components/admin/kit";
import { changeUserStatus, getUser, restrictEarner, unrestrictEarner, type R } from "@/lib/admin-api";
import { useApi } from "@/lib/use-api";
import { userActions, type UserAction } from "@/lib/admin-rules";
import { formatDate, formatDateTime, deviceFromUserAgent, humanize } from "@/lib/format";
import { formatNaira } from "@/lib/money";

export default function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const state = useApi<R>(s => getUser(id, s), [id]);
  const { busy, run } = useRun();
  const [action, setAction] = React.useState<(ReturnType<typeof userActions>[number]) | null>(null);
  const [restrict, setRestrict] = React.useState<"RESTRICT" | "LIFT" | null>(null);

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-small font-medium text-brand-link"><ArrowLeft className="h-4 w-4" />All users</Link>
      <Loadable state={state}>{d => {
        const u = d.user as R; const actions = userActions(u.status, u.accountType); const isEarner = u.accountType === "EARNER";
        return (<>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h1 className="text-page font-bold">{u.firstName} {u.lastName}</h1><p className="text-body text-muted-foreground">@{u.username} · {u.email}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={u.status} /><Badge tone="neutral">{humanize(u.accountType)}</Badge><Badge tone={u.emailVerifiedAt ? "success" : "warning"}>{u.emailVerifiedAt ? "Email verified" : "Email not verified"}</Badge></div></div>
            <div className="flex flex-wrap gap-2">
              {actions.map(a => <Button key={a.action} size="sm" variant={a.danger ? "danger" : a.action === "ACTIVATE" || a.action === "REINSTATE" ? "primary" : "outline"} onClick={() => setAction(a)}>{a.label}</Button>)}
              {isEarner && u.status === "ACTIVE" && <Button size="sm" variant="outline" onClick={() => setRestrict("RESTRICT")}>Restrict</Button>}
              {isEarner && u.status === "RESTRICTED" && <Button size="sm" variant="primary" onClick={() => setRestrict("LIFT")}>Lift restriction</Button>}
            </div>
          </div>
          {u.accountType === "ADMIN" && <Alert tone="info">Administrator accounts cannot be changed from here.</Alert>}
          {u.status === "PENDING_VERIFICATION" && <Alert tone="warning">Email delivery is not connected yet, so this person cannot verify their email. Activating the account also marks the email as verified.</Alert>}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card><CardHeader><CardTitle>Account</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              <Kv label="Joined">{formatDate(u.createdAt)}</Kv><Kv label="Referral code">{u.referralCode}</Kv>
              <Kv label="Referred by">{u.referredBy ? `@${u.referredBy.username}` : "—"}</Kv><Kv label="People referred">{u.referralsMade}</Kv>
              <Kv label="Open support tickets">{d.openSupportTickets}</Kv>
            </dl></CardContent></Card>
            {d.wallet && <Card><CardHeader><CardTitle>Wallet</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              {Object.entries(d.wallet as R).filter(([, v]) => typeof v === "number").map(([k, v]) => <Kv key={k} label={humanize(k.replace(/Kobo$/, "").replace(/([A-Z])/g, " $1"))}>{formatNaira(v as number)}</Kv>)}
            </dl></CardContent></Card>}
            {isEarner && <Card><CardHeader><CardTitle>Task work</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              {Object.keys(d.submissions).length === 0 ? <p className="text-body text-muted-foreground">No submissions yet.</p> : Object.entries(d.submissions).map(([k, v]) => <Kv key={k} label={humanize(k)}>{String(v)}</Kv>)}
            </dl>
              {d.risk && <p className="mt-2 text-small text-muted-foreground">Fraud flags: {d.risk.flags?.open ?? 0} open, {d.risk.flags?.confirmed ?? 0} confirmed.</p>}
              <Link className="mt-2 inline-block text-small font-medium text-brand-link hover:underline" href={`/admin/review?userId=${u.id}&status=APPROVED`}>See this earner’s submissions</Link></CardContent></Card>}
            {u.accountType === "ADVERTISER" && <Card><CardHeader><CardTitle>Campaigns</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              {d.campaigns.length === 0 ? <p className="text-body text-muted-foreground">No campaigns yet.</p> : d.campaigns.map((c: R) => <Kv key={c.status} label={humanize(c.status)}>{c.count} · {formatNaira(c.spentKobo)} spent</Kv>)}
            </dl><Link className="mt-2 inline-block text-small font-medium text-brand-link hover:underline" href={`/admin/campaigns?advertiserId=${u.id}`}>See this advertiser’s campaigns</Link></CardContent></Card>}
            {d.socialAccounts.length > 0 && <Card><CardHeader><CardTitle>Social accounts</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              {d.socialAccounts.map((s: R) => <Kv key={s.id} label={humanize(s.platform)}>@{s.username} <StatusBadge status={s.status} /></Kv>)}</dl></CardContent></Card>}
            {d.withdrawals.length > 0 && <Card><CardHeader><CardTitle>Withdrawals</CardTitle></CardHeader><CardContent><dl className="divide-y divide-border">
              {d.withdrawals.map((w: R) => <Kv key={w.status} label={humanize(w.status)}>{w.count} · {formatNaira(w.totalKobo)}</Kv>)}</dl></CardContent></Card>}
          </div>

          <Section title="Status history">
            {d.statusHistory.length === 0 ? <p className="text-body text-muted-foreground">No status changes yet.</p> : (
              <ul className="space-y-2">{d.statusHistory.map((h: R) => <li key={h.id} className="rounded-card border border-border bg-card p-3 text-body"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{humanize(h.action)}: {humanize(h.fromStatus)} → {humanize(h.toStatus)}</span><span className="text-small text-muted-foreground">{formatDateTime(h.createdAt)}</span></div>{h.reason && <p className="mt-1 text-muted-foreground">{h.reason}</p>}</li>)}</ul>)}
          </Section>
          <Section title="Recent sign-ins">
            {d.recentLogins.length === 0 ? <p className="text-body text-muted-foreground">No sign-ins recorded.</p> : (
              <ul className="space-y-1.5 text-body">{d.recentLogins.map((l: R, i: number) => <li key={i} className="flex flex-wrap justify-between gap-2 rounded-card border border-border bg-card px-3 py-2"><span>{deviceFromUserAgent(l.userAgent)}{l.ipAddress ? ` · ${l.ipAddress}` : ""}</span><span className="text-muted-foreground">{formatDateTime(l.createdAt)}</span></li>)}</ul>)}
          </Section>

          <ReasonDialog open={!!action} onOpenChange={o => !o && setAction(null)} title={`${action?.label} this account?`}
            description={action?.needsReason ? "The person is told their account changed. Write the reason for the record." : "The person is told their account changed."}
            min={action?.needsReason ? 5 : 0} danger={action?.danger} confirmLabel={action?.label}
            onSubmit={r => run("status", () => changeUserStatus(u.id, action!.action as UserAction, r), "Account updated", state.reload)} />
          <ReasonDialog open={!!restrict} onOpenChange={o => !o && setRestrict(null)} title={restrict === "RESTRICT" ? "Restrict this earner?" : "Lift the restriction?"}
            description={restrict === "RESTRICT" ? "They can still sign in and see their wallet, but cannot submit tasks or withdraw. Pending items are not changed automatically." : "They can submit tasks and withdraw again."}
            min={restrict === "RESTRICT" ? 5 : 3} label={restrict === "RESTRICT" ? "Reason" : "Note"} confirmLabel={restrict === "RESTRICT" ? "Restrict" : "Lift restriction"}
            onSubmit={r => run("restrict", () => (restrict === "RESTRICT" ? restrictEarner(u.id, r) : unrestrictEarner(u.id, r)), restrict === "RESTRICT" ? "Earner restricted" : "Restriction lifted", state.reload)} />
          {busy && <span className="sr-only" role="status">Working…</span>}
        </>);
      }}</Loadable>
    </div>
  );
}
