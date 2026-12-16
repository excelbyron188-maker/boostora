"use client";
import * as React from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { reasonOk } from "@/lib/admin-rules";

/** Page filters: changing any filter goes back to page 1. */
export function useFilters<F extends Record<string, string>>(initial: F) {
  const [f, setF] = React.useState<F>(initial);
  const [page, setPage] = React.useState(1);
  const set = React.useCallback((patch: Partial<F>) => { setF(p => ({ ...p, ...patch })); setPage(1); }, []);
  return { f, set, page, setPage };
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total?: number; onPage: (p: number) => void }) {
  if (pages <= 1 && total === undefined) return null;
  return (
    <div className="flex items-center justify-between gap-3 pt-3 text-small text-muted-foreground">
      <span>{total !== undefined ? `${total.toLocaleString("en-NG")} total` : ""}</span>
      <div className="flex items-center gap-1.5">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
        <span className="px-1 tabular-nums">Page {page} of {Math.max(1, pages)}</span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

/** Search box that waits for a pause in typing before it updates the filter. */
export function SearchBox({ value, onChange, placeholder = "Search…", className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const [text, setText] = React.useState(value);
  React.useEffect(() => { setText(t => (t.trim() === value ? t : value)); }, [value]);
  React.useEffect(() => { if (text === value) return; const t = setTimeout(() => onChange(text.trim()), 350); return () => clearTimeout(t); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input aria-label={placeholder} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-10 text-body placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40" />
      {text && (
        <button type="button" aria-label="Clear search" onClick={() => { setText(""); onChange(""); }}
          className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

export function Chips({ options, value, onChange }: { options: { value: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group">
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cn("rounded-full border px-3 py-1.5 text-small font-medium transition-colors", value === o.value ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card text-foreground/80 hover:bg-subtle")}>
          {o.label}{o.count !== undefined && o.count > 0 ? <span className="ml-1.5 opacity-80">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)} className="h-10 rounded-xl border border-border bg-card px-3 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Kv({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <div className={cn("flex items-start justify-between gap-4 py-2 text-body", className)}><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium">{children ?? "—"}</dd></div>;
}

/** A scroll box so wide tables never push the page sideways on a phone. */
export const TableWrap = ({ children }: { children: React.ReactNode }) => <div className="overflow-x-auto rounded-card border border-border bg-card">{children}</div>;

/** Run an action with a loading flag; success and failure both show a toast, and the screen reloads on success. */
export function useRun() {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = React.useCallback(async (key: string, fn: () => Promise<unknown>, success: string, after?: () => void) => {
    setBusy(key);
    try { await fn(); toast({ kind: "success", title: success }); after?.(); return true; }
    catch (e) { toast({ kind: "error", title: "That did not work", message: errorMessage(e) }); return false; }
    finally { setBusy(null); }
  }, [toast]);
  return { busy, run };
}

/**
 * A dialog that asks for a written reason/note before a decision. Used for every reject, suspend, fail and dismiss,
 * so the person affected can be told why. `min` 0 makes the note optional.
 */
export function ReasonDialog({ open, onOpenChange, title, description, label = "Reason", min = 5, confirmLabel = "Confirm", danger, onSubmit, extra }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; label?: string; min?: number; confirmLabel?: string; danger?: boolean;
  onSubmit: (reason: string) => Promise<boolean | void>; extra?: React.ReactNode;
}) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setText(""); setErr(null); } }, [open]);
  const submit = async () => {
    if (min > 0 && !reasonOk(text, min)) { setErr(`Write at least ${min} characters.`); return; }
    setBusy(true); setErr(null);
    try { const ok = await onSubmit(text.trim()); if (ok !== false) onOpenChange(false); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }}>
      <DialogContent title={title} description={description}>
        <div className="space-y-3">
          <div>
            <label htmlFor="reason-text" className="mb-1.5 block text-small font-medium">{label}{min === 0 ? " (optional)" : ""}</label>
            <Textarea id="reason-text" rows={3} value={text} onChange={e => setText(e.target.value)} maxLength={1000} />
          </div>
          {extra}
          {err && <Alert tone="error">{err}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
            <Button variant={danger ? "danger" : "primary"} onClick={submit} loading={busy}>{confirmLabel}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export const Section = ({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) => (
  <section><div className="mb-2.5 flex items-center justify-between gap-3"><h2 className="text-section font-bold">{title}</h2>{actions}</div>{children}</section>
);
