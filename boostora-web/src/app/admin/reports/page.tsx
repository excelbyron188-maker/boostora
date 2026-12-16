"use client";
import * as React from "react";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { FilterSelect } from "@/components/admin/kit";
import { downloadReport, type ReportName } from "@/lib/admin-api";
import { errorMessage } from "@/lib/use-api";
import { humanize } from "@/lib/format";

const day = (d: Date) => d.toISOString().slice(0, 10);
const REPORTS: { name: ReportName; title: string; text: string }[] = [
  { name: "revenue", title: "Revenue by day", text: "Delivered work per day: advertiser value, earner rewards and platform margin. An operating figure, not an accounting statement." },
  { name: "deposits", title: "Deposits", text: "Every wallet deposit in the period, with its reference." },
  { name: "withdrawals", title: "Withdrawals", text: "Withdrawal requests, amounts, fees and status. Bank details are never included." },
  { name: "transactions", title: "All transactions", text: "The full wallet ledger. Narrow it with the filters below." },
];
const TYPES = ["TASK_REWARD", "REFERRAL_REWARD", "DEPOSIT", "CAMPAIGN_DEBIT", "WITHDRAWAL", "REFUND", "ADJUSTMENT"];
const STATUSES = ["PENDING", "COMPLETED", "FAILED", "REVERSED"];

export default function ReportsPage() {
  const { toast } = useToast();
  const today = React.useMemo(() => new Date(), []);
  const [from, setFrom] = React.useState(() => day(new Date(today.getTime() - 29 * 86_400_000)));
  const [to, setTo] = React.useState(() => day(today));
  const [type, setType] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [busy, setBusy] = React.useState<ReportName | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const run = async (name: ReportName) => {
    if (!from || !to) return setErr("Choose a start and end date.");
    setBusy(name); setErr(null);
    try { await downloadReport(name, { from, to, type: type || undefined, status: status || undefined }); toast({ kind: "success", title: "Report downloaded" }); }
    catch (e) { setErr(errorMessage(e)); } finally { setBusy(null); }
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Financial reports" description="Download CSV files for your accounts. Dates are UTC days; a period can be up to 366 days." />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5"><Input aria-label="From date" type="date" className="h-10 w-[150px]" value={from} onChange={e => setFrom(e.target.value)} /><span className="text-muted-foreground">to</span><Input aria-label="To date" type="date" className="h-10 w-[150px]" value={to} onChange={e => setTo(e.target.value)} /></div>
        <FilterSelect label="Type (all transactions)" value={type} onChange={setType} options={[{ value: "", label: "All types" }, ...TYPES.map(t => ({ value: t, label: humanize(t) }))]} />
        <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: "", label: "All statuses" }, ...STATUSES.map(t => ({ value: t, label: humanize(t) }))]} />
      </div>
      {err && <Alert tone="error">{err}</Alert>}
      <div className="grid gap-3 md:grid-cols-2">
        {REPORTS.map(r => (
          <Card key={r.name}><CardContent className="space-y-2">
            <p className="text-title font-semibold">{r.title}</p>
            <p className="text-small text-muted-foreground">{r.text}</p>
            <Button variant="soft" size="sm" onClick={() => run(r.name)} loading={busy === r.name} disabled={busy !== null}><Download className="h-4 w-4" aria-hidden />Download CSV</Button>
          </CardContent></Card>
        ))}
      </div>
      <p className="text-meta text-muted-foreground">Every download is recorded in the audit log. The status filter applies to “Withdrawals” and “All transactions”; the type filter applies to “All transactions”.</p>
    </div>
  );
}
