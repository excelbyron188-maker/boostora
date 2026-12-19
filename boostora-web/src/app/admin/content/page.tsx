"use client";
import * as React from "react";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { Chips, useRun } from "@/components/admin/kit";
import { createAnnouncement, createFaq, deleteFaq, getAnnouncements, getFaqs, updateAnnouncement, updateFaq, type R } from "@/lib/admin-api";
import { errorMessage, useApi } from "@/lib/use-api";
import { formatDate, humanize } from "@/lib/format";

function FaqDialog({ faq, open, onClose, onDone }: { faq: R | null; open: boolean; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const [f, setF] = React.useState({ question: "", answer: "", category: "GENERAL", sortOrder: "0", isPublished: true });
  const [err, setErr] = React.useState<string | null>(null); const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setErr(null); setF(faq ? { question: faq.question, answer: faq.answer, category: faq.category, sortOrder: String(faq.sortOrder), isPublished: faq.isPublished } : { question: "", answer: "", category: "GENERAL", sortOrder: "0", isPublished: true }); } }, [open, faq]);
  const save = async () => {
    const sortOrder = Number(f.sortOrder); if (!Number.isInteger(sortOrder) || sortOrder < 0) return setErr("Order must be a whole number, 0 or more.");
    setBusy(true); setErr(null);
    try { const b = { question: f.question.trim(), answer: f.answer.trim(), category: f.category.trim() || "GENERAL", sortOrder, isPublished: f.isPublished }; if (faq) await updateFaq(faq.id, b); else await createFaq(b); toast({ kind: "success", title: faq ? "FAQ updated" : "FAQ added" }); onDone(); onClose(); }
    catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (<Dialog open={open} onOpenChange={o => !o && !busy && onClose()}><DialogContent variant="drawer" title={faq ? "Edit FAQ" : "New FAQ"}><div className="space-y-3">
    <Field id="fq" label="Question"><Input id="fq" value={f.question} onChange={e => setF({ ...f, question: e.target.value })} maxLength={300} /></Field>
    <Field id="fa" label="Answer"><Textarea id="fa" rows={6} value={f.answer} onChange={e => setF({ ...f, answer: e.target.value })} maxLength={4000} /></Field>
    <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="fc" label="Category"><Input id="fc" value={f.category} onChange={e => setF({ ...f, category: e.target.value })} maxLength={40} /></Field><Field id="fo" label="Order" hint="Smaller shows first"><Input id="fo" inputMode="numeric" value={f.sortOrder} onChange={e => setF({ ...f, sortOrder: e.target.value })} /></Field></div>
    <label className="flex items-center gap-2 text-body"><input type="checkbox" checked={f.isPublished} onChange={e => setF({ ...f, isPublished: e.target.checked })} />Published (visible to visitors)</label>
    {err && <Alert tone="error">{err}</Alert>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></div></div></DialogContent></Dialog>);
}

function Faqs() {
  const state = useApi<{ items: R[] }>(s => getFaqs(s));
  const { run } = useRun();
  const [edit, setEdit] = React.useState<{ faq: R | null } | null>(null); const [del, setDel] = React.useState<R | null>(null);
  return (<div className="space-y-3">
    <div className="flex justify-end"><Button onClick={() => setEdit({ faq: null })}><Plus className="h-4 w-4" />New FAQ</Button></div>
    {state.data === null && state.loading ? <Skeleton className="h-40 w-full rounded-card" /> : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
      : state.data.items.length === 0 ? <EmptyState title="No FAQs yet" message="Add the questions people ask most." /> : (
        <ul className="space-y-2">{state.data.items.map(q => (<li key={q.id} className="rounded-card border border-border bg-card p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold">{q.question}</p><p className="mt-0.5 text-meta text-muted-foreground">{humanize(q.category)} · order {q.sortOrder}</p></div>
            <div className="flex items-center gap-1.5">{q.isPublished ? <Badge tone="success">Published</Badge> : <Badge tone="neutral">Hidden</Badge>}
              <Button size="sm" variant="outline" onClick={() => run(q.id, () => updateFaq(q.id, { isPublished: !q.isPublished }), q.isPublished ? "FAQ hidden" : "FAQ published", state.reload)}>{q.isPublished ? "Hide" : "Publish"}</Button>
              <Button size="sm" variant="outline" onClick={() => setEdit({ faq: q })}>Edit</Button><Button size="sm" variant="outline" onClick={() => setDel(q)}>Delete</Button></div></div>
          <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-body text-muted-foreground">{q.answer}</p></li>))}</ul>)}
    <FaqDialog open={!!edit} faq={edit?.faq ?? null} onClose={() => setEdit(null)} onDone={state.reload} />
    <ConfirmDialog open={!!del} onOpenChange={o => !o && setDel(null)} title="Delete this FAQ?" description="It disappears for good. Hide it instead if you might want it back." danger confirmLabel="Delete" onConfirm={async () => { const q = del!; setDel(null); await run(q.id, () => deleteFaq(q.id), "FAQ deleted", state.reload); }} />
  </div>);
}

function Announcements() {
  const state = useApi<{ items: R[] }>(s => getAnnouncements(s));
  const { run } = useRun(); const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [f, setF] = React.useState({ title: "", body: "", audience: "ALL", expiresAt: "" }); const [err, setErr] = React.useState<string | null>(null); const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setBusy(true); setErr(null);
    try { await createAnnouncement({ title: f.title.trim(), body: f.body.trim(), audience: f.audience, ...(f.expiresAt ? { expiresAt: new Date(f.expiresAt + "T23:59:59").toISOString() } : {}) }); toast({ kind: "success", title: "Announcement published" }); setOpen(false); setF({ title: "", body: "", audience: "ALL", expiresAt: "" }); state.reload(); }
    catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  const now = Date.now();
  return (<div className="space-y-3">
    <div className="flex justify-end"><Button onClick={() => { setErr(null); setOpen(true); }}><Plus className="h-4 w-4" />New announcement</Button></div>
    {state.data === null && state.loading ? <Skeleton className="h-40 w-full rounded-card" /> : state.data === null ? <ErrorState message={state.error?.message} onRetry={state.reload} />
      : state.data.items.length === 0 ? <EmptyState title="No announcements yet" /> : (
        <ul className="space-y-2">{state.data.items.map(a => { const expired = a.expiresAt && Date.parse(a.expiresAt) < now; return (<li key={a.id} className="rounded-card border border-border bg-card p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{a.title}</p><p className="text-meta text-muted-foreground">For {humanize(a.audience)} · {a.expiresAt ? `expires ${formatDate(a.expiresAt)}` : "no expiry"}</p></div>
            <div className="flex items-center gap-1.5">{expired ? <Badge tone="neutral">Expired</Badge> : a.isActive ? <Badge tone="success">Showing</Badge> : <Badge tone="neutral">Off</Badge>}
              <Button size="sm" variant="outline" onClick={() => run(a.id, () => updateAnnouncement(a.id, { isActive: !a.isActive }), a.isActive ? "Announcement turned off" : "Announcement turned on", state.reload)}>{a.isActive ? "Turn off" : "Turn on"}</Button></div></div>
          <p className="mt-2 whitespace-pre-wrap text-body text-muted-foreground">{a.body}</p></li>); })}</ul>)}
    <Dialog open={open} onOpenChange={o => !busy && setOpen(o)}><DialogContent variant="drawer" title="New announcement" description="Signed-in people in the chosen group see it until it expires or you turn it off."><div className="space-y-3">
      <Field id="at" label="Title"><Input id="at" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} maxLength={150} /></Field>
      <Field id="ab" label="Message"><Textarea id="ab" rows={5} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} maxLength={3000} /></Field>
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3"><Field id="aa" label="Who sees it"><Select id="aa" value={f.audience} onChange={e => setF({ ...f, audience: e.target.value })}><option value="ALL">Everyone</option><option value="EARNERS">Earners</option><option value="ADVERTISERS">Advertisers</option></Select></Field>
        <Field id="ae" label="Expires (optional)"><Input id="ae" type="date" value={f.expiresAt} onChange={e => setF({ ...f, expiresAt: e.target.value })} /></Field></div>
      {err && <Alert tone="error">{err}</Alert>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Publish</Button></div></div></DialogContent></Dialog>
  </div>);
}

export default function Content() {
  const [tab, setTab] = React.useState("faqs");
  return (<div className="space-y-4"><PageHeader title="Content" description="FAQs and announcements people see on Boostora." />
    <Chips value={tab} onChange={setTab} options={[{ value: "faqs", label: "FAQs" }, { value: "announcements", label: "Announcements" }]} />{tab === "faqs" ? <Faqs /> : <Announcements />}</div>);
}
