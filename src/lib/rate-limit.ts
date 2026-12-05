import { headers } from "next/headers";

/**
 * Fixed-window, in-memory rate limiter. The app is one Node process on one SQLite file,
 * so a process-local map is enough (it resets on restart, which is fine for throttling).
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}

export type Limit = { limit: number; windowMs: number };

/** How many seconds `key` must wait, or 0 if it is under its limit (or null, meaning no key). Doesn't count anything. */
export function retryAfter(key: string | null, { limit }: Limit): number {
  if (key === null) return 0;
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now || b.count < limit) return 0;
  return Math.ceil((b.resetAt - now) / 1000);
}

/** Records one hit against `key` (a null key is skipped). */
export function hit(key: string | null, { windowMs }: Limit) {
  if (key === null) return;
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + windowMs });
  else b.count++;
}

export function reset(key: string) {
  buckets.delete(key);
}

/** How many reverse proxies we own sit in front of the app (TRUSTED_PROXY_HOPS). 0 means none. */
export function trustedProxyHops(): number {
  const n = Number(process.env.TRUSTED_PROXY_HOPS ?? 0);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/**
 * The client's IP, or null when it can't be known reliably.
 *
 * X-Forwarded-For is a list each proxy appends to, so anything left of our own proxies' entries
 * was written by the client and can be faked. With TRUSTED_PROXY_HOPS=N we take the Nth entry from
 * the right: the address our outermost proxy actually saw. With no trusted proxy we return null:
 * Next.js only fills the header from the socket when the client didn't send one, so it can't be
 * told apart from a forged value. Callers then fall back to limits that can't be spoofed.
 */
export async function clientIp(): Promise<string | null> {
  const hops = trustedProxyHops();
  if (!hops) return null;
  const chain = (await headers()).get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  return chain.length >= hops ? chain[chain.length - hops] : null;
}

/** Records a hit against every key: count an action under all the limits it falls under. */
export function hitAll(entries: [key: string | null, limit: Limit][]) {
  for (const [key, limit] of entries) hit(key, limit);
}

/** The longest wait across several limits, or 0 if none is exceeded. */
export function longestWait(entries: [key: string | null, limit: Limit][]) {
  return Math.max(0, ...entries.map(([key, limit]) => retryAfter(key, limit)));
}

export const waitMessage =(seconds: number) =>
  `Too many attempts. Try again in ${seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds}s`}.`;
