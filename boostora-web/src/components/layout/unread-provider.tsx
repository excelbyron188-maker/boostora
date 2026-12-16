"use client";
import * as React from "react";
import { getUnreadCount } from "@/lib/earner-api";

type Ctx = { count: number; refresh: () => void; setCount: (n: number) => void };
const UnreadContext = React.createContext<Ctx>({ count: 0, refresh: () => undefined, setCount: () => undefined });

/** One shared unread-notification count for the earner/advertiser shell (bell and bottom navigation read the same number). */
export const useUnreadCount = () => React.useContext(UnreadContext);

const POLL_MS = 90_000;

/**
 * Fetches the real count from the existing /api/notifications/unread-count endpoint once, then every 90 s
 * while the tab is visible, and when the tab becomes visible again. Failures keep the last known count.
 */
export function UnreadProvider({ children }: { children: React.ReactNode }) {
  const [count, setCountState] = React.useState(0);
  const inflight = React.useRef<AbortController | null>(null);
  const refresh = React.useCallback(() => {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    getUnreadCount(ctrl.signal).then(d => { if (!ctrl.signal.aborted && typeof d?.unreadCount === "number") setCountState(Math.max(0, d.unreadCount)); }).catch(() => undefined);
  }, []);
  const setCount = React.useCallback((n: number) => setCountState(Math.max(0, Math.floor(n))), []);
  React.useEffect(() => {
    refresh();
    const tick = () => { if (document.visibilityState === "visible") refresh(); };
    const t = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); inflight.current?.abort(); };
  }, [refresh]);
  const value = React.useMemo(() => ({ count, refresh, setCount }), [count, refresh, setCount]);
  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}
