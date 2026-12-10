import "server-only";

// In-memory sliding-window limiter for applicant pages (one container).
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
