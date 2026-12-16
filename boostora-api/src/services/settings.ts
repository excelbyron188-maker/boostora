import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { SETTING_DEFS } from "../lib/account-rules";

/**
 * Platform settings: the .env value is the default; a row in PlatformSetting overrides it.
 * Values are kept in memory so the code that needs them can read them without a database call.
 * Memory-based like the rate limiter: correct for one server process; other processes pick changes up within a minute.
 */
export type SettingKey = typeof SETTING_DEFS[number]["key"];

const defaults = (): Record<string, number> => Object.fromEntries(SETTING_DEFS.map(d => [d.key, (env as unknown as Record<string, number>)[d.key]]));
let current: Record<string, number> = defaults();
let overridden = new Set<string>();

export const getSetting = (key: SettingKey): number => current[key];
export const envDefault = (key: string): number => defaults()[key];
export const isOverridden = (key: string) => overridden.has(key);

export async function loadSettings() {
  const rows = await prisma.platformSetting.findMany();
  const next = defaults();
  const over = new Set<string>();
  for (const r of rows) if (r.key in next) { next[r.key] = r.value; over.add(r.key); } // unknown keys in the table are ignored
  current = next; overridden = over;
}
export const loadSettingsSafely = () => loadSettings().catch(e => console.error("Could not load platform settings; using defaults", e));
