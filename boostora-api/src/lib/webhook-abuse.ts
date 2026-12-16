/**
 * Invalid webhook signatures are intentionally not persisted: request bodies are untrusted and
 * unique payload hashes let an attacker grow ProviderEvent forever. Keep only a bounded hourly
 * in-memory counter and emit a coarse warning at the first and each hundredth occurrence.
 */
type Bucket = { windowStart: number; count: number; touchedAt: number };
const buckets = new Map<string, Bucket>();
const WINDOW_MS = 60 * 60_000;
const MAX_PROVIDERS = 16;

export function recordInvalidWebhookSignature(provider: string, now = Date.now()): number {
  const key = provider.toLowerCase().slice(0, 40);
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.windowStart >= WINDOW_MS || now < bucket.windowStart) {
    bucket = { windowStart: now, count: 0, touchedAt: now };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  bucket.touchedAt = now;
  if (bucket.count === 1 || bucket.count % 100 === 0) {
    console.warn(`[security] ${bucket.count} invalid ${key} webhook signature(s) observed in the current hour.`);
  }
  if (buckets.size > MAX_PROVIDERS) {
    const oldest = [...buckets.entries()].sort((a, b) => a[1].touchedAt - b[1].touchedAt)[0];
    if (oldest) buckets.delete(oldest[0]);
  }
  return bucket.count;
}

/** Test-only observable count without exposing mutable bucket state. */
export function invalidWebhookBucketCount(): number {
  return buckets.size;
}
