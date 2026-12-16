"use client";
import * as React from "react";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { addToast, toastDuration, type ToastItem, type ToastKind } from "@/lib/toast-queue";

type Ctx = { toast: (t: { kind?: ToastKind; title: string; message?: string }) => void };

const ToastContext = React.createContext<Ctx | null>(null);
export function useToast(): Ctx {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const ICONS = { success: CheckCircle2, error: AlertCircle, warning: AlertTriangle, info: Info } as const;
const STYLES = { success: "text-success", error: "text-error", warning: "text-warning", info: "text-brand-link" } as const;

/** Toasts are only for outcomes: callers show "success" after the server has confirmed, never before. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const itemsRef = React.useRef<ToastItem[]>([]);
  const timers = React.useRef(new Map<number, number>());
  const next = React.useRef(1);

  const clearTimer = React.useCallback((id: number) => { const t = timers.current.get(id); if (t !== undefined) { window.clearTimeout(t); timers.current.delete(id); } }, []);
  const dismiss = React.useCallback((id: number) => { clearTimer(id); itemsRef.current = itemsRef.current.filter(t => t.id !== id); setItems(itemsRef.current); }, [clearTimer]);
  const toast = React.useCallback<Ctx["toast"]>(({ kind = "info", title, message }) => {
    const id = next.current++;
    const r = addToast(itemsRef.current, { id, kind, title, message });
    if (!r.added) return;
    r.dropped.forEach(clearTimer);
    itemsRef.current = r.list; setItems(r.list);
    timers.current.set(id, window.setTimeout(() => dismiss(id), toastDuration(kind)));
  }, [clearTimer, dismiss]);
  React.useEffect(() => { const m = timers.current; return () => { m.forEach(t => window.clearTimeout(t)); m.clear(); }; }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-3 pt-safe">
        {items.map(t => {
          const Icon = ICONS[t.kind];
          return (
            <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-frame animate-in fade-in-0 slide-in-from-top-2">
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", STYLES[t.kind])} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold">{t.title}</p>
                {t.message && <p className="text-small text-muted-foreground">{t.message}</p>}
              </div>
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="-m-1.5 grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-subtle hover:text-foreground"><X className="h-4 w-4" aria-hidden /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
