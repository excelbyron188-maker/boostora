"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { readNoticeChoice, saveNoticeChoice, shouldShowCookieNotice } from "@/lib/cookie-notice";

/** One-time notice about browser storage. Waits for the browser (reads storage after mount) so the server and first client render match. */
export function CookieNotice() {
  const pathname = usePathname();
  const [stored, setStored] = React.useState<string | null | undefined>(undefined);
  const [dismissed, setDismissed] = React.useState(false);
  React.useEffect(() => { setStored(readNoticeChoice()); }, []);
  if (stored === undefined || dismissed || !shouldShowCookieNotice(pathname, stored)) return null;
  return (
    <div role="region" aria-label="Cookie notice" className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-[430px] px-3 pb-safe sm:max-w-md sm:pb-4">
      <div className="mb-3 rounded-card border border-border bg-card p-4 shadow-lg">
        <p className="text-body font-semibold">Your privacy</p>
        <p className="mt-1 text-meta text-muted-foreground">
          Boostora only stores what it needs to work: your sign-in session and your display choice. No advertising or tracking cookies.{" "}
          <Link href="/cookies" className="font-medium text-primary underline underline-offset-2">Read the cookie policy</Link>.
        </p>
        <Button className="mt-3 w-full" onClick={() => { saveNoticeChoice(); setDismissed(true); }}>Got it</Button>
      </div>
    </div>
  );
}
