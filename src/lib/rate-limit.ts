import crypto from "node:crypto";
import { headers } from "next/headers";
import { all, run } from "./db";

/**
 * Fixed-window rate limiter. Counters live in the database (rate_limits), so every server instance
 * shares them: on a serverless host each request may land on a different one. Keys are hashed
 * before they're stored, so the table holds no emails or IP addresses.
 */
export type Limit = { limit: number; windowMs: number };

const keyHash = (key: string) => crypto.createHash("sha256").update(key).digest("base64url");

let lastSweep = 0;
async function sweep(now: number) {
  if (now - lastSweep < 10 * 60_000) return;
  lastSweep = now;
  await run("DELETE FROM rate_limits WHERE reset_at <= ?", now);
}

/** How many seconds `key` must wait, or 0 if it is under its limit (or null, meaning no key). Doesn't count anything. */
export async function retryAfter(key: string | null, limit: Limit): Promise<number> {
  return longestWait([[key, limit]]);
}

/** Records one hit against `key` (a null key is skipped). */
export async function hit(key: string | null, limit: Limit) {
  await hitAll([[key, limit]]);
}

export async function reset(key: string) {
  await run("DELETE FROM rate_limits WHERE key = ?", keyHash(key));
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
export async function hitAll(entries: [key: string | null, limit: Limit][]) {
  const now = Date.now();
  for (const [key, { windowMs }] of entries) {
    if (key === null) continue;
    // A new or expired window starts over at 1; otherwise count up. (Both CASEs read the old row.)
    await run(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at <= ? THEN excluded.reset_at ELSE reset_at END`,
      keyHash(key), now + windowMs, now, now,
    );
  }
  await sweep(now);
}

/** The longest wait across several limits, or 0 if none is exceeded. One query for all of them. */
export async function longestWait(entries: [key: string | null, limit: Limit][]): Promise<number> {
  const keyed = entries.filter((e): e is [string, Limit] => e[0] !== null).map(([key, limit]) => [keyHash(key), limit] as const);
  if (!keyed.length) return 0;
  const now = Date.now();
  const rows = await all<{ key: string; count: number; reset_at: number }>(
    `SELECT key, count, reset_at FROM rate_limits WHERE reset_at > ? AND key IN (${keyed.map(() => "?").join(", ")})`,
    now, ...keyed.map(([k]) => k),
  );
  let wait = 0;
  for (const [k, { limit }] of keyed) {
    const b = rows.find((r) => r.key === k);
    if (b && b.count >= limit) wait = Math.max(wait, Math.ceil((b.reset_at - now) / 1000));
  }
  return wait;
}

export const waitMessage = (seconds: number) =>
  `Too many attempts. Try again in ${seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds}s`}.`;
