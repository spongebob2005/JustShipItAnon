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

/** How many seconds `key` must wait, or 0 if it is under its limit. Doesn't count anything. */
export function retryAfter(key: string, { limit }: Limit): number {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now || b.count < limit) return 0;
  return Math.ceil((b.resetAt - now) / 1000);
}

/** Records one hit against `key`. */
export function hit(key: string, { windowMs }: Limit) {
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + windowMs });
  else b.count++;
}

export function reset(key: string) {
  buckets.delete(key);
}

/**
 * Best-effort client IP. Behind a reverse proxy (the usual production setup) the first
 * X-Forwarded-For entry is the client. It can be spoofed when there is no proxy, which is
 * why login is also throttled per account, not only per IP.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
}

export const waitMessage = (seconds: number) =>
  `Too many attempts. Try again in ${seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds}s`}.`;
