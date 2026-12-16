"use client";
import * as React from "react";

/** The current time in ms, refreshed every `intervalMs` while `enabled` (used for countdowns). */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, enabled]);
  return now;
}

/** A value that follows `value` after it has stopped changing for `delayMs` (search boxes). */
export function useDebounced<T>(value: T, delayMs = 350): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => { const id = window.setTimeout(() => setV(value), delayMs); return () => window.clearTimeout(id); }, [value, delayMs]);
  return v;
}
