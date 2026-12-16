"use client";
import * as React from "react";
import { Plus, Search } from "lucide-react";
import { BalanceCard } from "@/components/app/balance-card";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { ThemeToggle } from "@/components/theme-provider";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { formatNaira, parseNairaToKobo } from "@/lib/money";

const SWATCHES = [
  ["Deep green", "#064D2B", "bg-brand-deep"], ["Forest", "#063D25", "bg-brand-forest"], ["Green", "#08783D", "bg-brand-green"], ["Lime", "#B3F34B", "bg-brand-lime"],
  ["Soft lime", "#D9F8A8", "bg-brand-lime-soft"], ["Pale green", "#EFF9E8", "bg-brand-pale"], ["Success", "#198C45", "bg-success"], ["Warning", "#E5A52A", "bg-warning"], ["Error", "#D94841", "bg-error"], ["Info", "#08783D", "bg-info"], ["Warning text", "#9A6A0A", "bg-warning-foreground"],
] as const;
const STATUSES = ["ACTIVE", "PENDING", "APPROVED", "REJECTED", "PAUSED", "PROCESSING", "PAID", "FAILED", "SUSPENDED", "CANCELLED"];

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3"><h2 className="text-section font-bold">{title}</h2>{children}</section>
);

/** Developer reference page for the design system. Not linked from the product; remove or protect before launch. */
export function Showcase() {
  const { toast } = useToast();
  const [confirm, setConfirm] = React.useState(false);
  const [amount, setAmount] = React.useState("5,000.50");
  const kobo = parseNairaToKobo(amount);

  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-8">
      <div><Logo /><h1 className="mt-4 text-page font-extrabold">Boostora design system</h1><p className="text-body text-muted-foreground">Stage 16 reference, refined in Stage 26. Every screen is built from these pieces.</p></div>

      <Section title="Theme"><ThemeToggle className="max-w-xs" /></Section>

      <Section title="Colour">
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
          {SWATCHES.map(([name, hex, cls]) => (
            <div key={name}><div className={`h-14 rounded-xl border border-border ${cls}`} /><p className="mt-1 text-small font-medium">{name}</p><p className="text-meta text-muted-foreground">{hex}</p></div>
          ))}
        </div>
      </Section>

      <Section title="Typography (Inter)">
        <Card><CardContent className="space-y-1.5">
          <p className="text-greeting font-extrabold">Greeting 30</p><p className="text-page font-bold">Page title 26</p><p className="text-section font-bold">Section heading 19</p>
          <p className="text-title font-semibold">Card title 15</p><p className="text-body">Body text 14 — clear and compact.</p><p className="text-small text-muted-foreground">Supporting text 12.5</p><p className="text-meta text-muted-foreground">Metadata 11</p>
        </CardContent></Card>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap gap-2.5">
          <Button>Primary</Button><Button variant="dark">Dark</Button><Button variant="outline">Outline</Button><Button variant="soft">Soft</Button>
          <Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button><Button variant="link">Link</Button><Button loading>Loading</Button><Button disabled>Disabled</Button>
          <Button size="sm">Small</Button><Button size="lg">Large</Button><Button size="icon" aria-label="Add"><Plus className="h-5 w-5" /></Button>
        </div>
      </Section>

      <Section title="Form fields">
        <Card><CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="f1" label="Username" hint="3–24 letters, numbers or underscores"><Input id="f1" placeholder="ada_o" /></Field>
          <Field id="f2" label="Email" error="Enter a valid email address."><Input id="f2" aria-invalid="true" aria-describedby="f2-error" defaultValue="ada@" /></Field>
          <Field id="f3" label="Platform"><Select id="f3" defaultValue="INSTAGRAM"><option value="INSTAGRAM">Instagram</option><option value="TIKTOK">TikTok</option></Select></Field>
          <Field id="f4" label="Search"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input id="f4" className="pl-9" placeholder="Search tasks" /></div></Field>
          <div className="sm:col-span-2"><Field id="f5" label="Instructions"><Textarea id="f5" placeholder="What should the earner do?" /></Field></div>
          <div className="sm:col-span-2"><Field id="f6" label="Amount (₦)" hint={kobo === null ? "Not a valid amount" : `${kobo} kobo → ${formatNaira(kobo)}`}><Input id="f6" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></Field></div>
        </CardContent></Card>
      </Section>

      <Section title="Badges and statuses">
        <div className="flex flex-wrap gap-2"><Badge tone="lime">Reward</Badge>{STATUSES.map(s => <StatusBadge key={s} status={s} />)}</div>
      </Section>

      <Section title="Financial surfaces">
        <BalanceCard label="Available balance" balanceKobo={1_245_000} secondary={[{ label: "Pending", kobo: 180_000 }, { label: "Total earned", kobo: 4_860_000 }]} actions={<Button size="sm">Withdraw</Button>} />
        <div className="grid grid-cols-2 gap-3"><StatCard label="Approved" value="42" hint="this month" /><StatCard label="In review" value="3" /></div>
        <Card><CardHeader><CardTitle>Card with header</CardTitle><Badge tone="success">Live</Badge></CardHeader><CardContent className="text-body text-muted-foreground">Cards use a 20px radius, a hairline border and a soft green-tinted shadow.</CardContent></Card>
      </Section>

      <Section title="Table">
        <Table>
          <THead><tr><TH>User</TH><TH>Amount</TH><TH>Status</TH></tr></THead>
          <TBody>
            <TR><TD>ada_o</TD><TD className="tabular-nums">{formatNaira(1_500_000)}</TD><TD><StatusBadge status="PENDING" /></TD></TR>
            <TR><TD>tunde22</TD><TD className="tabular-nums">{formatNaira(700_000)}</TD><TD><StatusBadge status="PAID" /></TD></TR>
          </TBody>
        </Table>
      </Section>

      <Section title="Dialogs and toasts">
        <div className="flex flex-wrap gap-2.5">
          <Dialog><DialogTrigger asChild><Button variant="outline">Modal</Button></DialogTrigger><DialogContent title="Modal" description="Short forms and messages."><p className="text-body">Content goes here.</p></DialogContent></Dialog>
          <Dialog><DialogTrigger asChild><Button variant="outline">Bottom sheet</Button></DialogTrigger><DialogContent variant="sheet" title="Bottom sheet" description="Used on phones for pickers and filters."><p className="text-body">Content goes here.</p></DialogContent></Dialog>
          <Dialog><DialogTrigger asChild><Button variant="outline">Detail drawer</Button></DialogTrigger><DialogContent variant="drawer" title="Detail drawer" description="Used by admin for user and submission details."><p className="text-body">Content goes here.</p></DialogContent></Dialog>
          <Button variant="danger" onClick={() => setConfirm(true)}>Confirm dialog</Button>
          <Button variant="soft" onClick={() => toast({ kind: "success", title: "Saved", message: "Your changes were saved." })}>Success toast</Button>
          <Button variant="soft" onClick={() => toast({ kind: "error", title: "Could not save", message: "Please try again." })}>Error toast</Button>
        </div>
        <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Suspend this account?" description="The user will be signed out and cannot sign in until reinstated." confirmLabel="Suspend" danger onConfirm={() => { setConfirm(false); toast({ kind: "info", title: "Demo only", message: "Nothing was changed." }); }} />
      </Section>

      <Section title="Loading, empty and error states">
        <div className="flex items-center gap-3"><Spinner /><Skeleton className="h-4 w-40" /><Skeleton className="h-10 w-10 rounded-full" /></div>
        <EmptyState title="No tasks yet" message="New tasks appear here as advertisers launch campaigns." action={<Button size="sm">Refresh</Button>} />
        <ErrorState title="Could not load tasks" message="Check your connection and try again." onRetry={() => toast({ title: "Retrying…" })} />
      </Section>
    </div>
  );
}
