export type AccountType = "EARNER" | "ADVERTISER" | "ADMIN";

export const HOME: Record<AccountType, string> = { EARNER: "/earner", ADVERTISER: "/advertiser", ADMIN: "/admin" };
export const homeFor = (t: AccountType) => HOME[t];

/**
 * Where to go after signing in. Only follows `next` when it is a path inside the person's own area,
 * so a crafted link cannot send them to another site or into another role's pages.
 */
export function safeNext(next: string | null | undefined, accountType: AccountType): string {
  const home = HOME[accountType];
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\") || next.includes("://")) return home;
  return next === home || next.startsWith(`${home}/`) || next.startsWith(`${home}?`) ? next : home;
}
