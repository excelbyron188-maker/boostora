"use client";
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { cleanQuery, MAX_QUERY, MIN_QUERY, moveHighlight, searchAdmin, type SearchOutcome } from "@/lib/admin-search";
import { cn } from "@/lib/utils";

/**
 * Header search across users, campaigns, tasks, transactions and tickets.
 * Arrow keys pick a result, Enter opens it. Enter with nothing picked searches Users, as the old header box did.
 */
export function GlobalSearch({ className, autoFocus, onNavigate }: { className?: string; autoFocus?: boolean; onNavigate?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const listId = React.useId();
  const [text, setText] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [result, setResult] = React.useState<(SearchOutcome & { q: string }) | null>(null);
  const [active, setActive] = React.useState(-1);
  const q = cleanQuery(text);
  const ready = q.length >= MIN_QUERY;

  React.useEffect(() => {
    setActive(-1);
    if (!ready) { setResult(null); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchAdmin(q, ctrl.signal).then(r => { if (!ctrl.signal.aborted) setResult({ ...r, q }); });
    }, 350);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, ready]);

  React.useEffect(() => { setOpen(false); }, [pathname]);

  const current = ready && result?.q === q ? result : null;
  const loading = ready && !current;
  // Every row the arrow keys can reach: the matches, then each group's "See all" link.
  const rows = current?.groups.flatMap(g => [...g.items.map(i => i.href), ...(g.total > g.items.length ? [g.allHref] : [])]) ?? [];
  const showPanel = open && ready;
  const optionId = (i: number) => `${listId}-opt-${i}`;

  React.useEffect(() => { if (active >= 0) document.getElementById(`${listId}-opt-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active, listId]);

  const go = (href: string) => { setOpen(false); setText(""); onNavigate?.(); router.push(href); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setActive(a => moveHighlight(a, e.key === "ArrowDown" ? 1 : -1, rows.length)); }
    else if (e.key === "Enter") { e.preventDefault(); if (showPanel && rows[active]) go(rows[active]); else if (q) go(`/admin/users?q=${encodeURIComponent(q)}`); }
    else if (e.key === "Escape" && showPanel) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  };

  let index = -1;
  const row = (href: string, children: React.ReactNode) => {
    const i = ++index;
    return (
      <div key={`${i}-${href}`} id={optionId(i)} role="option" aria-selected={i === active}
        onMouseEnter={() => setActive(i)} onClick={() => go(href)}
        className={cn("cursor-pointer rounded-lg px-3 py-2", i === active && "bg-brand-pale")}>
        {children}
      </div>
    );
  };

  return (
    <div role="search" className={cn("relative", className)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <Search className="pointer-events-none absolute left-3 top-5 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input role="combobox" aria-label="Search the admin area" aria-expanded={showPanel} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={showPanel && active >= 0 ? optionId(active) : undefined}
        value={text} maxLength={MAX_QUERY} autoFocus={autoFocus} autoComplete="off" spellCheck={false}
        onChange={e => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
        placeholder="Search users, campaigns, tasks, references, tickets…"
        className="h-10 w-full rounded-xl border border-border bg-subtle pl-9 pr-10 text-body placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40" />
      {text && (
        <button type="button" aria-label="Clear search" onClick={() => { setText(""); setResult(null); }}
          className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-link/40">
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
      <p role="status" className="sr-only">{showPanel ? (loading ? "Searching" : `${current!.groups.reduce((n, g) => n + g.items.length, 0)} results shown`) : ""}</p>
      {showPanel && (
        <div onMouseDown={e => e.preventDefault()} className="absolute inset-x-0 top-12 z-40 max-h-[70dvh] overflow-y-auto rounded-card border border-border bg-card p-1.5 shadow-frame">
          {loading && <p className="px-3 py-3 text-small text-muted-foreground">Searching…</p>}
          {current && current.failed.length > 0 && <p className="px-3 py-2 text-small text-error">Could not search: {current.failed.join(", ")}.</p>}
          {current && current.groups.length === 0 && <p className="px-3 py-3 text-small text-muted-foreground">{current.failed.length ? "No matches in the areas that could be searched." : `No matches for “${q}”.`}</p>}
          <div id={listId} role="listbox" aria-label="Search results">
            {current?.groups.map(g => (
              <div key={g.key} role="group" aria-label={g.label}>
                <p aria-hidden className="px-3 pb-1 pt-2 text-meta font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p>
                {g.items.map(it => row(it.href, <><span className="block truncate text-body font-semibold">{it.title}</span><span className="block truncate text-meta text-muted-foreground">{it.detail}</span></>))}
                {g.total > g.items.length && row(g.allHref, <span className="text-small font-medium text-brand-link">See all {g.total.toLocaleString("en-NG")}</span>)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
