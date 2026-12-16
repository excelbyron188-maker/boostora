"use client";
import * as React from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/**
 * "Install app" button. Rendered only when the browser itself says the site can be installed (the `beforeinstallprompt` event),
 * so it never appears on browsers or screens where it would do nothing, and never once the app is already installed.
 * (iPhone Safari does not offer this event; people there use Share → Add to Home Screen.)
 */
export function InstallApp() {
  const [evt, setEvt] = React.useState<InstallEvent | null>(null);
  React.useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    const onInstalled = () => setEvt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  if (!evt) return null;
  return (
    <section aria-labelledby="install-heading">
      <h2 id="install-heading" className="mb-2 text-title font-semibold">Install app</h2>
      <Button variant="outline" onClick={async () => { await evt.prompt(); await evt.userChoice.catch(() => undefined); setEvt(null); }}>
        <Download className="h-4 w-4" aria-hidden />Add Boostora to your device
      </Button>
      <p className="mt-1.5 text-meta text-muted-foreground">Opens in its own window. You still need an internet connection to use it.</p>
    </section>
  );
}
