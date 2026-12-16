"use client";
import * as React from "react";

/**
 * Onboarding progress that is only about the screen (dismissed card, finished tour, steps the person has opened).
 * It is a convenience stored in this browser, per account id, and never holds anything sensitive.
 * Real completion (verified account, first task, bank account, funds, campaigns) always comes from the API, not from here.
 */
export type OnboardingState = { dismissed: boolean; tourDone: boolean; seen: string[] };
export const EMPTY_STATE: OnboardingState = { dismissed: false, tourDone: false, seen: [] };
export const storageKey = (userId: string) => `boostora.onboarding.v1.${userId}`;

/** Turns whatever is in storage into a valid state; anything unexpected falls back to the empty state. */
export function parseState(raw: string | null): OnboardingState {
  if (!raw) return EMPTY_STATE;
  try {
    const v = JSON.parse(raw) as Partial<OnboardingState> | null;
    if (!v || typeof v !== "object") return EMPTY_STATE;
    return {
      dismissed: v.dismissed === true,
      tourDone: v.tourDone === true,
      seen: Array.isArray(v.seen) ? v.seen.filter((s): s is string => typeof s === "string").slice(0, 20) : [],
    };
  } catch { return EMPTY_STATE; }
}

export type OnboardingStep = {
  id: string; title: string; hint: string; href: string; optional?: boolean;
  /** Real completion from the API. Leave undefined while loading or if the data could not be loaded. */
  done?: boolean;
  /** For steps that are only "go and have a look": done once the person has opened the link. */
  markOnVisit?: boolean;
};

export const stepDone = (step: OnboardingStep, seen: string[]): boolean | undefined => step.done ?? (step.markOnVisit ? seen.includes(step.id) : undefined);

export function useOnboarding(userId: string | undefined) {
  const [state, setState] = React.useState<OnboardingState>(EMPTY_STATE);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    if (!userId) return;
    let raw: string | null = null;
    try { raw = window.localStorage.getItem(storageKey(userId)); } catch { /* storage unavailable */ }
    setState(parseState(raw)); setReady(true);
  }, [userId]);
  const update = React.useCallback((patch: Partial<OnboardingState>) => {
    setState(prev => {
      const next = { ...prev, ...patch };
      if (userId) { try { window.localStorage.setItem(storageKey(userId), JSON.stringify(next)); } catch { /* storage unavailable */ } }
      return next;
    });
  }, [userId]);
  const markSeen = React.useCallback((id: string) => setState(prev => {
    if (prev.seen.includes(id)) return prev;
    const next = { ...prev, seen: [...prev.seen, id] };
    if (userId) { try { window.localStorage.setItem(storageKey(userId), JSON.stringify(next)); } catch { /* storage unavailable */ } }
    return next;
  }), [userId]);
  return { state, ready, update, markSeen };
}
