"use client";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Spinner } from "@/components/ui/states";
import { homeFor, safeNext, type AccountType } from "@/lib/auth-paths";
import { useSession } from "./session-provider";

const FullScreenSpinner = () => <div className="grid min-h-dvh place-items-center bg-card"><Spinner className="h-7 w-7" /></div>;

/**
 * Wrap an area's layout. Signed-out visitors go to sign-in (and come back afterwards); someone signed in with the
 * wrong account type is sent to their own area. This only hides screens: the API enforces the same rules on every request.
 */
export function RequireRole({ role, children }: { role: AccountType; children: React.ReactNode }) {
  const { status, user, endedReason } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  React.useEffect(() => {
    if (status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}${endedReason ? `&reason=${endedReason}` : ""}`);
    else if (status === "authenticated" && user && user.accountType !== role) router.replace(homeFor(user.accountType));
  }, [status, user, role, pathname, endedReason, router]);
  if (status !== "authenticated" || !user || user.accountType !== role) return <FullScreenSpinner />;
  return <>{children}</>;
}

/** Wrap sign-in / sign-up screens: someone already signed in is sent to their own area instead. */
export function GuestOnly({ children }: { children: React.ReactNode }) {
  const { status, user } = useSession();
  const router = useRouter();
  const next = useSearchParams().get("next");
  React.useEffect(() => { if (status === "authenticated" && user) router.replace(safeNext(next, user.accountType)); }, [status, user, next, router]);
  if (status === "loading" || status === "authenticated") return <FullScreenSpinner />;
  return <>{children}</>;
}
