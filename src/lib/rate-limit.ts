import { headers } from "next/headers";

// In-memory limiter for public forms (one app instance). Good enough to stop
// casual abuse; put Cloudflare in front if you ever need more.
const hits = new Map<string, number[]>();

export async function rateLimited(bucket: string, max: number, windowMs: number) {
  const h = await headers();
  // The first X-Forwarded-For entry is whatever the browser sent, so an
  // attacker could change it on every try to dodge the limit. Railway's proxy
  // sets X-Real-IP and appends the real address last, so trust those.
  const ip = h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  // Drop stale entries now and then so the map can't grow without limit.
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 3_600_000)) hits.delete(k);
  return recent.length > max;
}
