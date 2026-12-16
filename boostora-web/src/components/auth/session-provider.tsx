"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { setUnauthorizedHandler } from "@/lib/api";
import { fetchMe, logout, type AuthUser } from "@/lib/auth";

type Status = "loading" | "authenticated" | "anonymous";
type Ctx = {
  status: Status; user: AuthUser | null;
  /** Why the last session ended on its own: the token expired/was rejected, or the account is no longer active. */
  endedReason: "expired" | "inactive" | null;
  signIn: (user: AuthUser) => void;
  signOut: () => Promise<void>;
};
const SessionContext = React.createContext<Ctx | null>(null);
export function useSession(): Ctx {
  const ctx = React.useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = React.useState<Status>("loading");
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [endedReason, setEndedReason] = React.useState<Ctx["endedReason"]>(null);

  // The API client calls this when it is told the session has ended (expired token, suspension, password change).
  React.useEffect(() => {
    setUnauthorizedHandler(code => { setUser(null); setStatus("anonymous"); setEndedReason(code === "ACCOUNT_NOT_ACTIVE" ? "inactive" : "expired"); });
    return () => setUnauthorizedHandler(null);
  }, []);

  // On first load, remove the obsolete browser-readable token and restore the HttpOnly cookie session.
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try { window.localStorage.removeItem("boostora.token"); window.sessionStorage.removeItem("boostora.token"); } catch { /* storage may be unavailable */ }
      try {
        const me = await fetchMe();
        if (!cancelled) { setUser(me); setStatus("authenticated"); }
      } catch {
        if (cancelled) return;
        setStatus("anonymous");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const signIn = React.useCallback((u: AuthUser) => { setUser(u); setStatus("authenticated"); setEndedReason(null); }, []);
  const signOut = React.useCallback(async () => {
    await logout(); setUser(null); setStatus("anonymous"); setEndedReason(null); router.replace("/login");
  }, [router]);

  const value = React.useMemo(() => ({ status, user, endedReason, signIn, signOut }), [status, user, endedReason, signIn, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
