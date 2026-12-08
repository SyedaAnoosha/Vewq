import "server-only";

// Small in-memory limiter for the public applicant pages (one web container).
// Sliding window per key: at most `limit` hits per `windowMs`.
const hits = new Map<string, number[]>();

export function rateLimited(
  key: string,
  limit = 30,
  windowMs = 5 * 60_000,
  now = Date.now(),
): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  }
  return recent.length > limit;
}
