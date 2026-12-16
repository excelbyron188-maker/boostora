"use client";
import * as React from "react";
import { ApiError } from "./api";

export type AsyncState<T> = { data: T | null; error: ApiError | null; loading: boolean; reload: () => void; setData: React.Dispatch<React.SetStateAction<T | null>> };

/**
 * Load something from the API when the screen opens (and again when `deps` change or `reload()` is called).
 * Ignores answers that arrive after the screen changed or closed, so a slow response never overwrites a newer one.
 */
export function useApi<T>(load: (signal: AbortSignal) => Promise<T>, deps: React.DependencyList = []): AsyncState<T> {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<ApiError | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [tick, setTick] = React.useState(0);
  const loadRef = React.useRef(load);
  loadRef.current = load;
  React.useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true); setError(null);
    loadRef.current(ctrl.signal)
      .then(d => { if (!ctrl.signal.aborted) { setData(d); setLoading(false); } })
      .catch(e => {
        if (ctrl.signal.aborted || (e as Error).name === "AbortError") return;
        setError(e instanceof ApiError ? e : new ApiError("Something went wrong. Please try again.", 0, "UNKNOWN_ERROR"));
        setLoading(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = React.useCallback(() => setTick(t => t + 1), []);
  return { data, error, loading, reload, setData };
}

/** Message to show for a failed action. */
export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
