"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";

export type TourStop = { href: string; title: string; text: string };

const HIGHLIGHT = ["rounded-xl", "ring-2", "ring-brand-link", "ring-offset-2"];

/**
 * Short optional tour of the bottom navigation. It is not modal: there is no overlay, nothing is locked,
 * the person can keep using the app, press Skip, or press Escape at any time.
 */
export function Tour({ stops, onClose }: { stops: TourStop[]; onClose: () => void }) {
  const [i, setI] = React.useState(0);
  const stop = stops[i];
  const last = i === stops.length - 1;

  React.useEffect(() => {
    const el = document.querySelector<HTMLElement>(`nav[aria-label="Main"] a[href="${stop.href}"]`);
    el?.classList.add(...HIGHLIGHT);
    return () => el?.classList.remove(...HIGHLIGHT);
  }, [stop.href]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <section role="region" aria-label="Quick tour" className="fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto w-full max-w-[430px] px-4 animate-in fade-in-0 slide-in-from-bottom-2">
      <div className="rounded-card border border-border bg-card p-4 shadow-frame">
        <p className="text-meta font-semibold uppercase tracking-wide text-brand-link">Step {i + 1} of {stops.length}</p>
        <p aria-live="polite" className="mt-1 text-title font-semibold">{stop.title}</p>
        <p className="text-small text-muted-foreground">{stop.text}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => onClose()}>Skip tour</Button>
          <div className="flex gap-2">
            {i > 0 && <Button variant="outline" size="sm" onClick={() => setI(i - 1)}>Back</Button>}
            <Button size="sm" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? "Done" : "Next"}</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
