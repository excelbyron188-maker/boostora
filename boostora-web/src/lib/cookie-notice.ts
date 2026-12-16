/** Cookie notice rules (Stage 43). Boostora only stores what it needs to work (sign-in session, theme, this notice), so the notice informs and records that it was seen. */
export const COOKIE_NOTICE_KEY = "boostora.cookie-notice.v1";

/** Signed-in areas carry a fixed bottom bar; the notice is shown on public and sign-in pages, which every new visitor passes through first. */
export function isSignedInArea(pathname: string | null | undefined): boolean {
  const p = pathname ?? "";
  return ["/earner", "/advertiser", "/admin"].some(a => p === a || p.startsWith(a + "/"));
}

export function shouldShowCookieNotice(pathname: string | null | undefined, stored: string | null): boolean {
  if (stored) return false;
  return !isSignedInArea(pathname);
}

export function readNoticeChoice(): string | null {
  try { return window.localStorage.getItem(COOKIE_NOTICE_KEY); } catch { return null; }
}

/** Returns false if the browser blocks storage; the caller then just hides the notice for this visit. */
export function saveNoticeChoice(): boolean {
  try { window.localStorage.setItem(COOKIE_NOTICE_KEY, new Date().toISOString()); return true; } catch { return false; }
}
