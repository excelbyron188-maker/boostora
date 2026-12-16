/**
 * Theme preference (Stage 36). The choice is stored in this browser only (localStorage, a non-sensitive preference);
 * it is never sent to the server and never touches authentication.
 */
export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_KEY = "boostora-theme";
export const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" },
];

/** Anything that is not exactly light or dark means "follow the device". */
export const parsePreference = (raw: unknown): ThemePreference => (raw === "light" || raw === "dark" ? raw : "system");
export const resolveTheme = (pref: ThemePreference, systemDark: boolean): ResolvedTheme => (pref === "system" ? (systemDark ? "dark" : "light") : pref);
/** Next choice for a single cycle button: system, then light, then dark. */
export const nextPreference = (p: ThemePreference): ThemePreference => (p === "system" ? "light" : p === "light" ? "dark" : "system");

/**
 * Runs in <head> before the page is painted, so there is no flash of the wrong theme. It only reads the stored choice and sets
 * data-theme on <html>; every step is guarded, so a blocked localStorage or matchMedia falls back to light and never throws.
 * Keep in step with parsePreference/resolveTheme above (tests/theme.test.ts runs this exact string).
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=null;try{p=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}var d=false;try{d=window.matchMedia("(prefers-color-scheme: dark)").matches}catch(e){}document.documentElement.setAttribute("data-theme",p==="dark"||(p!=="light"&&d)?"dark":"light")}catch(e){}})();`;
