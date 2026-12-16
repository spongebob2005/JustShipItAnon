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

/**
 * Counts this attempt against every key first, then says whether it may go ahead: the longest wait
 * among counters now over their limit, or 0. Counting before deciding is what makes parallel bursts
 * honest: with check-then-count, 40 simultaneous guesses all saw an empty counter and all ran.
 * Each counter is bumped and read back in one atomic statement (a null key is skipped).
 */
export async function consume(entries: [key: string | null, limit: Limit][]): Promise<number> {
  const now = Date.now();
  let wait = 0;
  for (const [key, { limit, windowMs }] of entries) {
    if (key === null) continue;
    // A new or expired window starts over at 1; otherwise count up. (Both CASEs read the old row.)
    const [row] = await all<{ count: number; reset_at: number }>(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at <= ? THEN excluded.reset_at ELSE reset_at END
       RETURNING count, reset_at`,
      keyHash(key), now + windowMs, now, now,
    );
    if (row && Number(row.count) > limit) wait = Math.max(wait, Math.ceil((Number(row.reset_at) - now) / 1000));
  }
  await sweep(now);
  return wait;
}

/** Takes back one counted attempt (e.g. the IP counter after a successful login). */
export async function refund(key: string | null) {
  if (key === null) return;
  await run("UPDATE rate_limits SET count = MAX(count - 1, 0) WHERE key = ?", keyHash(key));
}

export const waitMessage = (seconds: number) =>
  `Too many attempts. Try again in ${seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds}s`}.`;
