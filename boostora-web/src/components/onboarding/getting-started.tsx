"use client";
import * as React from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, Circle, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSession } from "@/components/auth/session-provider";
import { stepDone, useOnboarding, type OnboardingStep } from "@/lib/onboarding";
import { Tour, type TourStop } from "./tour";

/**
 * Dismissible getting-started card for the Earner and Advertiser home screens.
 * Steps come from the caller (built from data the dashboard already has); nothing here invents progress.
 * It never blocks any route, and hides itself once every step is done or the person dismisses it.
 */
export function GettingStarted({ steps, ready, tour }: { steps: OnboardingStep[]; /** true once the data behind the steps has finished loading */ ready: boolean; tour: TourStop[] }) {
  const { user } = useSession();
  const ob = useOnboarding(user?.id);
  const [touring, setTouring] = React.useState(false);
  // Finishing and skipping both mark the tour as seen, so it is never pushed on the person again.
  const { update } = ob;
  const closeTour = React.useCallback(() => { setTouring(false); update({ tourDone: true }); }, [update]);

  if (!user || !ob.ready || !ready || ob.state.dismissed) return null;
  const marks = steps.map(s => stepDone(s, ob.state.seen));
  const doneCount = marks.filter(m => m === true).length;
  if (doneCount === steps.length) return null;

  return (
    <>
      <Card aria-labelledby="getting-started-title">
        <CardContent className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 id="getting-started-title" className="text-title font-semibold">Getting started</h2>
              <p className="text-small text-muted-foreground">{doneCount} of {steps.length} done. Nothing here is required.</p>
            </div>
            <Button variant="ghost" size="icon" className="-mr-2 -mt-1 h-9 w-9" aria-label="Dismiss getting started" onClick={() => ob.update({ dismissed: true })}><X className="h-4 w-4" aria-hidden /></Button>
          </div>
          <div role="progressbar" aria-label="Getting started progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} className="h-1.5 overflow-hidden rounded-full bg-brand-pale">
            <div className="h-full rounded-full bg-brand-link transition-[width]" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ul className="divide-y divide-border">
            {steps.map((s, idx) => {
              const done = marks[idx] === true;
              return (
                <li key={s.id}>
                  <Link href={s.href} onClick={() => { if (s.markOnVisit) ob.markSeen(s.id); }} className="flex items-center gap-3 py-2.5">
                    {done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />}
                    <span className="min-w-0 flex-1">
                      <span className={done ? "block text-body text-muted-foreground line-through" : "block text-body font-semibold"}>{s.title}{done && <span className="sr-only"> (done)</span>}{s.optional && !done && <Badge tone="neutral" className="ml-2 align-middle">Optional</Badge>}</span>
                      {!done && <span className="block text-small text-muted-foreground">{s.hint}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
          {!ob.state.tourDone && <Button variant="soft" size="sm" block onClick={() => setTouring(true)}>Take a 1-minute tour</Button>}
        </CardContent>
      </Card>
      {touring && <Tour stops={tour} onClose={closeTour} />}
    </>
  );
}
