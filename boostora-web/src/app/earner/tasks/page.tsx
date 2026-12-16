"use client";
import * as React from "react";
import { ListChecks, Search, SlidersHorizontal, X } from "lucide-react";
import { ListSkeleton } from "@/components/earner/loadable";
import { TaskCard } from "@/components/earner/task-card";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Input, Select, Label } from "@/components/ui/input";
import { getTasks, type Task } from "@/lib/earner-api";
import { PLATFORM_KEYS, platformLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/use-api";
import { useDebounced } from "@/lib/use-now";

const SORTS = [{ v: "newest", l: "Newest first" }, { v: "reward_desc", l: "Highest reward" }, { v: "reward_asc", l: "Lowest reward" }, { v: "expiring", l: "Ending soonest" }];

export default function TasksPage() {
  const [search, setSearch] = React.useState("");
  const q = useDebounced(search.trim());
  const [platform, setPlatform] = React.useState("");
  const [sort, setSort] = React.useState("newest");
  const [hideMine, setHideMine] = React.useState(false);
  const [filtersOpen, setFiltersOpen] = React.useState(false);

  const [items, setItems] = React.useState<Task[]>([]);
  const [page, setPage] = React.useState(1);
  const [pages, setPages] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [moreLoading, setMoreLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);

  // First page again whenever a filter changes.
  React.useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true); setError(null);
    getTasks({ q: q || undefined, platform: platform || undefined, sort, hideMine, page: 1 }, ctrl.signal)
      .then(d => { setItems(d.items); setPage(1); setPages(d.pages); setTotal(d.total); setLoading(false); })
      .catch(e => { if (ctrl.signal.aborted || (e as Error).name === "AbortError") return; setError(errorMessage(e)); setLoading(false); });
    return () => ctrl.abort();
  }, [q, platform, sort, hideMine, tick]);

  async function loadMore() {
    setMoreLoading(true);
    try {
      const d = await getTasks({ q: q || undefined, platform: platform || undefined, sort, hideMine, page: page + 1 });
      setItems(prev => { const seen = new Set(prev.map(t => t.id)); return [...prev, ...d.items.filter(t => !seen.has(t.id))]; });
      setPage(d.page); setPages(d.pages);
    } catch (e) { setError(errorMessage(e)); } finally { setMoreLoading(false); }
  }

  const activeFilters = (sort !== "newest" ? 1 : 0) + (hideMine ? 1 : 0);
  return (
    <div className="space-y-4">
      <PageHeader title="Tasks" description="Pick a task, complete it, send your proof and get paid." />

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input aria-label="Search tasks" placeholder="Search tasks" value={search} onChange={e => setSearch(e.target.value)} className="pl-10" />
          {search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><X className="h-4 w-4" /></button>}
        </div>
        <Button variant="outline" size="icon" className="relative h-11 w-11 rounded-xl" aria-label="Filters and sorting" onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="h-5 w-5" aria-hidden />
          {activeFilters > 0 && <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-brand-deep text-[10px] font-bold text-white">{activeFilters}</span>}
        </Button>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none" role="group" aria-label="Platform">
        {[["", "All"], ...PLATFORM_KEYS.map(k => [k, platformLabel(k)])].map(([k, label]) => (
          <button key={k} type="button" aria-pressed={platform === k} onClick={() => setPlatform(k)}
            className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-small font-semibold transition-colors", platform === k ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-card text-foreground hover:bg-subtle")}>{label}</button>
        ))}
      </div>

      {loading ? <ListSkeleton rows={5} />
        : error && items.length === 0 ? <ErrorState message={error} onRetry={() => setTick(t => t + 1)} />
        : items.length === 0 ? (
          <EmptyState icon={ListChecks} title={q || platform || hideMine ? "No tasks match" : "No tasks right now"}
            message={q || platform || hideMine ? "Try a different search or clear the filters." : "New tasks appear here as advertisers launch campaigns. Check back soon."}
            action={(q || platform || hideMine) ? <Button variant="outline" size="sm" onClick={() => { setSearch(""); setPlatform(""); setHideMine(false); setSort("newest"); }}>Clear filters</Button> : undefined} />
        ) : (
          <>
            <p className="text-small text-muted-foreground" aria-live="polite">{total} {total === 1 ? "task" : "tasks"} available</p>
            <ul className="space-y-2.5">{items.map(t => <li key={t.id}><TaskCard task={t} /></li>)}</ul>
            {error && <p role="alert" className="text-center text-small text-error">{error}</p>}
            {page < pages && <Button variant="outline" block loading={moreLoading} onClick={loadMore}>Show more</Button>}
          </>
        )}

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent variant="sheet" title="Sort and filter">
          <div className="space-y-4">
            <div><Label htmlFor="sort">Sort by</Label><Select id="sort" value={sort} onChange={e => setSort(e.target.value)}>{SORTS.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}</Select></div>
            <label className="flex items-start gap-3 rounded-2xl border border-border p-3.5">
              <input type="checkbox" checked={hideMine} onChange={e => setHideMine(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[hsl(var(--brand-green))]" />
              <span><span className="block text-body font-semibold">Hide tasks I already did</span><span className="text-small text-muted-foreground">Leaves out tasks you have submitted or that were approved.</span></span>
            </label>
            <div className="flex gap-2">
              <Button variant="outline" block onClick={() => { setSort("newest"); setHideMine(false); }}>Reset</Button>
              <Button block onClick={() => setFiltersOpen(false)}>Done</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
