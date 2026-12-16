import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { nextPreference, parsePreference, resolveTheme, THEME_INIT_SCRIPT, THEME_KEY } from "../src/lib/theme";

describe("preference rules", () => {
  it("accepts only light or dark; anything else follows the device", () => {
    expect(parsePreference("light")).toBe("light"); expect(parsePreference("dark")).toBe("dark");
    for (const v of [null, undefined, "", "system", "DARK", "blue", 3, {}]) expect(parsePreference(v)).toBe("system");
  });
  it("resolves against the device setting only for system", () => {
    expect(resolveTheme("system", true)).toBe("dark"); expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light"); expect(resolveTheme("dark", false)).toBe("dark");
  });
  it("cycles system, light, dark", () => { expect(nextPreference("system")).toBe("light"); expect(nextPreference("light")).toBe("dark"); expect(nextPreference("dark")).toBe("system"); });
});

/** Runs the real inline script against a fake page and returns the data-theme it sets. */
function runScript(env: { stored?: string | null; systemDark?: boolean; storageThrows?: boolean; matchMediaThrows?: boolean }) {
  const attrs: Record<string, string> = {};
  const window = {
    localStorage: { getItem: (k: string) => { if (env.storageThrows) throw new Error("blocked"); return k === THEME_KEY ? env.stored ?? null : null; } },
    matchMedia: () => { if (env.matchMediaThrows) throw new Error("none"); return { matches: !!env.systemDark }; },
  };
  const document = { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; } } };
  runInNewContext(THEME_INIT_SCRIPT, { window, document, localStorage: window.localStorage });
  return attrs["data-theme"];
}

describe("pre-paint script", () => {
  it("applies the stored choice, else the device setting", () => {
    expect(runScript({ stored: "dark" })).toBe("dark"); expect(runScript({ stored: "light", systemDark: true })).toBe("light");
    expect(runScript({ systemDark: true })).toBe("dark"); expect(runScript({ systemDark: false })).toBe("light");
    expect(runScript({ stored: "garbage", systemDark: true })).toBe("dark");
  });
  it("never throws and falls back sensibly when storage or matchMedia are unavailable", () => {
    expect(runScript({ storageThrows: true, systemDark: true })).toBe("dark");
    expect(runScript({ storageThrows: true, matchMediaThrows: true })).toBe("light");
    expect(runScript({ stored: "dark", matchMediaThrows: true })).toBe("dark");
  });
});
