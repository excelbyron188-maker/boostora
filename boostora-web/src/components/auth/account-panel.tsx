"use client";
import * as React from "react";
import { LogOut } from "lucide-react";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSession } from "./session-provider";
import { useToast } from "@/components/ui/toast";

/** Who is signed in, with a sign-out button. Shown on the Profile screens until Stages 18/19 build the full profile. */
export function AccountPanel() {
  const { user, signOut } = useSession();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  if (!user) return null;
  return (
    <Card><CardContent className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><p className="text-title font-semibold">{user.firstName} {user.lastName}</p><p className="truncate text-small text-muted-foreground">@{user.username} · {user.email}</p></div>
        <StatusBadge status={user.status} />
      </div>
      <Button variant="outline" block loading={busy} onClick={async () => { setBusy(true); try { await signOut(); } catch { toast({ kind: "error", title: "Could not sign out", message: "Check your connection and try again. Your session is still active." }); } finally { setBusy(false); } }}><LogOut className="h-4 w-4" aria-hidden />Sign out</Button>
    </CardContent></Card>
  );
}

/** Greeting for the Earner home. */
export function Greeting({ children }: { children?: React.ReactNode }) {
  const { user } = useSession();
  return <>{user ? user.firstName : children}</>;
}
