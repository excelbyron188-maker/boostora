import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isIP } from "node:net";
import { domainToASCII } from "node:url";

// Mozilla Public Suffix List snapshot. Keep this file updated from publicsuffix.org/list/public_suffix_list.dat.
let cachedRules: { exact: Set<string>; wildcard: Set<string>; exception: Set<string> } | undefined;
function rules() {
  if (cachedRules) return cachedRules;
  const candidates = [
    join(process.cwd(), "src/lib/public-suffix-list.dat"),
    join(process.cwd(), "boostora-api/src/lib/public-suffix-list.dat"),
    join(__dirname, "public-suffix-list.dat"),
    join(__dirname, "../../src/lib/public-suffix-list.dat"),
  ];
  const dataPath = candidates.find(existsSync);
  if (!dataPath) throw new Error("Bundled public suffix list is missing. Restore src/lib/public-suffix-list.dat before starting the API.");
  const source = readFileSync(dataPath, "utf8");
  const exact = new Set<string>(), wildcard = new Set<string>(), exception = new Set<string>();
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim().toLowerCase();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("!")) exception.add(line.slice(1));
    else if (line.startsWith("*.")) wildcard.add(line.slice(2));
    else exact.add(line);
  }
  cachedRules = { exact, wildcard, exception };
  return cachedRules;
}

/** Returns the registrable domain using ICANN and private PSL rules; null for IPs, localhost and public suffixes. */
export function getRegistrableDomain(inputHost: string): string | null {
  const rawHost = inputHost.trim().replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!rawHost || isIP(rawHost)) return null;
  const host = domainToASCII(rawHost);
  if (!host || host === "localhost" || !host.includes(".")) return null;
  const labels = host.split(".");
  const { exact, wildcard, exception } = rules();
  let publicSuffixLength = 1; // PSL prevailing rule.
  let exceptionLength = 0;
  for (let i = 0; i < labels.length; i++) {
    const candidate = labels.slice(i).join(".");
    const length = labels.length - i;
    if (exception.has(candidate) && length > exceptionLength) exceptionLength = length;
    if (exact.has(candidate) && length > publicSuffixLength) publicSuffixLength = length;
    if (i > 0 && wildcard.has(candidate) && length + 1 > publicSuffixLength) publicSuffixLength = length + 1;
  }
  if (exceptionLength) publicSuffixLength = exceptionLength - 1;
  if (labels.length <= publicSuffixLength) return null;
  return labels.slice(-(publicSuffixLength + 1)).join(".");
}

const MANAGED_PLATFORM_SUFFIXES = ["onrender.com", "vercel.app", "netlify.app", "herokuapp.com", "pages.dev"];
export function isManagedPlatformHost(inputHost: string): boolean {
  const host = domainToASCII(inputHost.trim().replace(/\.$/, "").toLowerCase());
  return !!host && MANAGED_PLATFORM_SUFFIXES.some(suffix => host === suffix || host.endsWith(`.${suffix}`));
}
