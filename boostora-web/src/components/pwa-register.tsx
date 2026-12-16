"use client";
import * as React from "react";

/**
 * Registers the offline-page service worker (public/sw.js) in production builds only.
 * The worker caches nothing but the static offline page, so it cannot show stale balances or private data; see the comments in sw.js.
 * Failure to register is silent: the site works exactly as before without it.
 */
export function PwaRegister() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
