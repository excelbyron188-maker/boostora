"use client";
import * as React from "react";
import { errorMessage } from "./use-api";
import type { Paged } from "./earner-api";

/** A list that loads page 1 when `deps` change and appends further pages on `more()`. */
export function usePaged<T extends { id: string }>(fetchPage: (page: number, signal: AbortSignal) => Promise<Paged<T>>, deps: React.DependencyList = []) {
  const [items, setItems] = React.useState<T[]>([]);
  const [page, setPage] = React.useState(1);
  const [pages, setPages] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [moreLoading, setMoreLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const fetchRef = React.useRef(fetchPage); fetchRef.current = fetchPage;

  React.useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true); setError(null);
    fetchRef.current(1, ctrl.signal)
      .then(d => { setItems(d.items); setPage(1); setPages(d.pages); setLoading(false); })
      .catch(e => { if (ctrl.signal.aborted || (e as Error).name === "AbortError") return; setError(errorMessage(e)); setLoading(false); });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const more = React.useCallback(async () => {
    setMoreLoading(true);
    try {
      const d = await fetchRef.current(page + 1, new AbortController().signal);
      setItems(prev => { const seen = new Set(prev.map(i => i.id)); return [...prev, ...d.items.filter(i => !seen.has(i.id))]; });
      setPage(d.page); setPages(d.pages);
    } catch (e) { setError(errorMessage(e)); } finally { setMoreLoading(false); }
  }, [page]);

  return { items, setItems, loading, moreLoading, error, hasMore: page < pages, more, reload: () => setTick(t => t + 1) };
}
