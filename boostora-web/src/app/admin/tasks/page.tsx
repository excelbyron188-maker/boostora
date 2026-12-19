"use client";
import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { Chips, FilterSelect, Pager, SearchBox, TableWrap, useFilters, useRun } from "@/components/admin/kit";
import { createTask, editTask, getTask, getTasks, setTaskStatus, type R } from "@/lib/admin-api";
import { errorMessage, useApi } from "@/lib/use-api";
import { formatDate, humanize, platformLabel, PLATFORM_KEYS } from "@/lib/format";
import { formatNaira, parseNairaToKobo } from "@/lib/money";

const PROOFS = ["SCREENSHOT_OR_USERNAME", "SCREENSHOT", "USERNAME", "LINK", "ANY"];
type Form = { title: string; platform: string; engagementType: string; targetUrl: string; instructions: string; reward: string; quantity: string; proofType: string; expiresAt: string };
const blank: Form = { title: "", platform: "INSTAGRAM", engagementType: "", targetUrl: "", instructions: "", reward: "", quantity: "100", proofType: "SCREENSHOT_OR_USERNAME", expiresAt: "" };

function TaskDialog({ open, task, onClose, onDone }: { open: boolean; task: R | null; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const [f, setF] = React.useState<Form>(blank); const [err, setErr] = React.useState<string | null>(null); const [busy, setBusy] = React.useState(false);
  const detail = useApi<R>(s => (task ? getTask(task.id, s) : Promise.resolve({})), [task?.id, open]);
  React.useEffect(() => {
    if (!open) return; setErr(null);
    if (!task) setF(blank);
    else if (detail.data?.task) { const t = detail.data.task; setF({ title: t.title, platform: t.platform, engagementType: t.engagementType, targetUrl: t.targetUrl, instructions: t.instructions, reward: String(t.rewardKobo / 100), quantity: String(t.requiredQuantity), proofType: t.proofType, expiresAt: t.expiresAt ? t.expiresAt.slice(0, 10) : "" }); }
  }, [open, task, detail.data]);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF(p => ({ ...p, [k]: e.target.value }));
  const managed = !!detail.data?.task?.managedByCampaign;
  const save = async () => {
    const rewardKobo = parseNairaToKobo(f.reward); const qty = Number(f.quantity);
    if (!rewardKobo || rewardKobo < 1) return setErr("Enter the reward in naira, for example 25 or 25.50.");
    if (!Number.isInteger(qty) || qty < 1) return setErr("Quantity must be a whole number of 1 or more.");
    setBusy(true); setErr(null);
    try {
      const body: R = { title: f.title.trim(), instructions: f.instructions.trim(), engagementType: f.engagementType.trim(), targetUrl: f.targetUrl.trim(), rewardKobo, requiredQuantity: qty, proofType: f.proofType, ...(f.expiresAt ? { expiresAt: new Date(f.expiresAt + "T23:59:59").toISOString() } : {}) };
      if (task) { if (!f.expiresAt) body.expiresAt = null; const r = await editTask(task.id, body); toast({ kind: "success", title: "Task updated", message: r.note }); }
      else { await createTask({ ...body, platform: f.platform }); toast({ kind: "success", title: "Task created" }); }
      onDone(); onClose();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent variant="drawer" title={task ? "Edit task" : "New task"} description={task ? "A new reward applies to submissions made from now on." : "Hand-made tasks are paid from the platform, not from an advertiser’s wallet."}>
        {task && detail.loading && !detail.data ? <Skeleton className="h-64 w-full" /> : (
          <div className="space-y-3">
            {managed && <Alert tone="info">This task comes from an advertiser campaign. Its quantity, price and target are managed by the campaign.</Alert>}
            <Field id="t-title" label="Title"><Input id="t-title" value={f.title} onChange={set("title")} maxLength={120} disabled={managed} /></Field>
            {!task && <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="t-plat" label="Platform"><Select id="t-plat" value={f.platform} onChange={set("platform")}>{PLATFORM_KEYS.map(p => <option key={p} value={p}>{platformLabel(p)}</option>)}</Select></Field>
              <Field id="t-type" label="Engagement" hint="e.g. likes, follows"><Input id="t-type" value={f.engagementType} onChange={set("engagementType")} /></Field></div>}
            <Field id="t-url" label="Target link"><Input id="t-url" value={f.targetUrl} onChange={set("targetUrl")} placeholder="https://…" disabled={managed} /></Field>
            <Field id="t-ins" label="Instructions"><Textarea id="t-ins" rows={4} value={f.instructions} onChange={set("instructions")} maxLength={3000} disabled={managed} /></Field>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="t-rew" label="Reward (₦)"><Input id="t-rew" inputMode="decimal" value={f.reward} onChange={set("reward")} disabled={managed} /></Field>
              <Field id="t-qty" label="Spots"><Input id="t-qty" inputMode="numeric" value={f.quantity} onChange={set("quantity")} disabled={managed} /></Field></div>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="t-proof" label="Proof required"><Select id="t-proof" value={f.proofType} onChange={set("proofType")} disabled={managed}>{PROOFS.map(p => <option key={p} value={p}>{humanize(p)}</option>)}</Select></Field>
              <Field id="t-exp" label="Expires (optional)"><Input id="t-exp" type="date" value={f.expiresAt} onChange={set("expiresAt")} disabled={managed} /></Field></div>
            {err && <Alert tone="error">{err}</Alert>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose} disabled={busy}>Close</Button>{!managed && <Button onClick={save} loading={busy}>{task ? "Save changes" : "Create task"}</Button>}</div>
          </div>)}
      </DialogContent>
    </Dialog>
  );
}

function Tasks() {
  const sp = useSearchParams();
  const { f, set, page, setPage } = useFilters({ q: sp.get("q") ?? "", status: "", platform: "", source: "", sort: "newest" });
  const state = useApi(s => getTasks({ ...f, page }, s), [f.q, f.status, f.platform, f.source, f.sort, page]);
  const { run } = useRun();
  const [edit, setEdit] = React.useState<{ task: R | null } | null>(null);
  return (
    <div className="space-y-4">
      <PageHeader title="Tasks" description="Set rewards, spots and availability. Campaign tasks are managed from their campaign." actions={<Button onClick={() => setEdit({ task: null })}><Plus className="h-4 w-4" />New task</Button>} />
      <Chips value={f.status} onChange={status => set({ status })} options={[{ value: "", label: "All" }, ...["AVAILABLE", "PAUSED", "COMPLETED", "ARCHIVED"].map(s => ({ value: s, label: humanize(s) }))]} />
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-[220px] flex-1" value={f.q} onChange={q => set({ q })} placeholder="Search tasks" />
        <FilterSelect label="Platform" value={f.platform} onChange={platform => set({ platform })} options={[{ value: "", label: "All platforms" }, ...PLATFORM_KEYS.map(p => ({ value: p, label: platformLabel(p) }))]} />
        <FilterSelect label="Source" value={f.source} onChange={source => set({ source })} options={[{ value: "", label: "Any source" }, { value: "manual", label: "Hand-made" }, { value: "campaign", label: "From campaigns" }]} />
        <FilterSelect label="Sort" value={f.sort} onChange={sort => set({ sort })} options={[{ value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }, { value: "reward_desc", label: "Highest reward" }]} />
      </div>
      {state.data === null && state.loading ? <Skeleton className="h-64 w-full rounded-card" />
        : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
        : state.data.items.length === 0 ? <EmptyState title="No tasks match" />
        : (<>
          <TableWrap><Table>
            <THead><tr><TH>Task</TH><TH className="text-right">Reward</TH><TH className="text-right">Spots left</TH><TH>Status</TH><TH>Expires</TH><TH /></tr></THead>
            <TBody>{state.data.items.map(t => (
              <TR key={t.id}>
                <TD><div className="max-w-[300px] truncate font-semibold">{t.title}</div><div className="text-meta text-muted-foreground">{platformLabel(t.platform)} · {humanize(t.engagementType)} {t.managedByCampaign && <Badge tone="info" className="ml-1">Campaign</Badge>}</div></TD>
                <TD className="text-right tabular-nums">{formatNaira(t.rewardKobo)}</TD>
                <TD className="text-right tabular-nums">{t.spotsLeft} / {t.requiredQuantity}{t.pendingSubmissions > 0 && <div className="text-meta text-warning">{t.pendingSubmissions} to review</div>}</TD>
                <TD><StatusBadge status={t.status} /></TD><TD className="text-muted-foreground">{t.expiresAt ? formatDate(t.expiresAt) : "—"}</TD>
                <TD><div className="flex gap-1.5"><Button size="sm" variant="outline" onClick={() => setEdit({ task: t })}>{t.managedByCampaign ? "View" : "Edit"}</Button>
                  {!t.managedByCampaign && t.status === "AVAILABLE" && <Button size="sm" variant="outline" onClick={() => run(t.id, () => setTaskStatus(t.id, "PAUSED"), "Task paused", state.reload)}>Pause</Button>}
                  {!t.managedByCampaign && t.status === "PAUSED" && <Button size="sm" variant="soft" onClick={() => run(t.id, () => setTaskStatus(t.id, "AVAILABLE"), "Task available again", state.reload)}>Resume</Button>}
                  {!t.managedByCampaign && (t.status === "AVAILABLE" || t.status === "PAUSED") && <Button size="sm" variant="outline" onClick={() => run(t.id, () => setTaskStatus(t.id, "ARCHIVED"), "Task archived", state.reload)}>Archive</Button>}</div></TD>
              </TR>))}</TBody>
          </Table></TableWrap>
          <Pager page={state.data.page} pages={state.data.pages} total={state.data.total} onPage={setPage} />
        </>)}
      <TaskDialog open={!!edit} task={edit?.task ?? null} onClose={() => setEdit(null)} onDone={state.reload} />
    </div>
  );
}

function FromUrl() { return <Tasks key={useSearchParams().toString()} />; }
export default function Page() { return <Suspense fallback={<Skeleton className="h-64 w-full rounded-card" />}><FromUrl /></Suspense>; }
