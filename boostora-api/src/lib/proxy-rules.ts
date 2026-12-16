/** Render is one trusted proxy hop; Cloudflare in front of Render is two. Never trust an unbounded chain. */
export function parseTrustProxyHops(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 1;
  if (!/^\d+$/.test(raw.trim())) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 3.");
  const hops = Number(raw);
  if (!Number.isSafeInteger(hops) || hops < 0 || hops > 3) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 3.");
  return hops;
}

/** Mirrors Express's numeric trust-proxy chain selection for deterministic configuration tests. */
export function resolveClientIpFromForwarded(remoteAddress: string, forwardedFor: string | undefined, trustedHops: number): string {
  const forwarded = (forwardedFor ?? "").split(",").map(value => value.trim()).filter(Boolean);
  const chain = [...forwarded, remoteAddress];
  return chain[Math.max(0, chain.length - 1 - trustedHops)] ?? remoteAddress;
}
