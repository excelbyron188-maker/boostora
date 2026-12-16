"use client";
import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { nextPreference, parsePreference, resolveTheme, THEME_KEY, THEME_OPTIONS, type ResolvedTheme, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Ctx = { preference: ThemePreference; resolved: ResolvedTheme; setPreference: (p: ThemePreference) => void; ready: boolean };
const ThemeContext = React.createContext<Ctx | null>(null);

const readStored = (): ThemePreference => { try { return parsePreference(window.localStorage.getItem(THEME_KEY)); } catch { return "system"; } };
const systemDark = () => { try { return window.matchMedia("(prefers-color-scheme: dark)").matches; } catch { return false; } };

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Server and first client render both start as "system"/"light", so hydration matches; the real values are read after mount.
  const [preference, setPref] = React.useState<ThemePreference>("system");
  const [resolved, setResolved] = React.useState<ResolvedTheme>("light");
  const [ready, setReady] = React.useState(false);

  const apply = React.useCallback((p: ThemePreference) => {
    const r = resolveTheme(p, systemDark());
    document.documentElement.setAttribute("data-theme", r);
    setResolved(r);
  }, []);

  React.useEffect(() => { const p = readStored(); setPref(p); apply(p); setReady(true); }, [apply]);

  React.useEffect(() => {
    if (preference !== "system") return;
    let mq: MediaQueryList | null = null;
    try { mq = window.matchMedia("(prefers-color-scheme: dark)"); } catch { return; }
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq!.removeEventListener("change", on);
  }, [preference, apply]);

  // Another tab changed the choice.
  React.useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === null) { const p = readStored(); setPref(p); apply(p); } };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, [apply]);

  const setPreference = React.useCallback((p: ThemePreference) => {
    try { if (p === "system") window.localStorage.removeItem(THEME_KEY); else window.localStorage.setItem(THEME_KEY, p); } catch { /* storage blocked: the choice lasts until the page closes */ }
    setPref(p); apply(p);
  }, [apply]);

  const value = React.useMemo(() => ({ preference, resolved, setPreference, ready }), [preference, resolved, setPreference, ready]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Ctx {
  const c = React.useContext(ThemeContext);
  if (!c) throw new Error("useTheme must be used inside ThemeProvider");
  return c;
}

const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

/** Three-way choice (System / Light / Dark) for settings screens. */
export function ThemeToggle({ className }: { className?: string }) {
  const { preference, setPreference, ready } = useTheme();
  return (
    <div role="radiogroup" aria-label="Appearance" className={cn("grid grid-cols-3 gap-1 rounded-xl bg-subtle p-1", className)}>
      {THEME_OPTIONS.map(o => {
        const Icon = ICONS[o.value], on = ready && preference === o.value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => setPreference(o.value)}
            className={cn("flex h-10 items-center justify-center gap-1.5 rounded-lg text-small font-semibold transition-colors", on ? "bg-card text-foreground shadow-card" : "text-muted-foreground hover:text-foreground")}>
            <Icon className="h-4 w-4" aria-hidden />{o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Compact icon button for headers: each press moves system → light → dark. */
export function ThemeSwitch({ className }: { className?: string }) {
  const { preference, resolved, setPreference, ready } = useTheme();
  const Icon = ready ? ICONS[preference] : Monitor;
  const label = ready ? `Appearance: ${preference === "system" ? `system (${resolved})` : preference}. Press to change.` : "Appearance";
  return (
    <button type="button" aria-label={label} title={label} onClick={() => setPreference(nextPreference(preference))}
      className={cn("grid h-10 w-10 place-items-center rounded-full text-foreground transition-colors hover:bg-subtle", className)}>
      <Icon className="h-5 w-5" aria-hidden />
    </button>
  );
}
