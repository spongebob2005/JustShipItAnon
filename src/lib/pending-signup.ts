import { get, run } from "./db";
import { hashToken, looksLikeToken, newToken } from "./tokens";

/**
 * A developer sign-up becomes an account only when its emailed link is used. Until then it is a
 * pending row: name, email, password hash and terms acceptance, keyed by the link's hash.
 */
export type PendingSignup = { email: string; name: string; password_hash: string; terms_accepted_at: number };

/** Stores a sign-up and returns the token for its confirmation link. */
export async function createPendingSignup(p: PendingSignup, ttlMs: number): Promise<string> {
  const token = newToken();
  const now = Date.now();
  await run("DELETE FROM pending_signups WHERE expires_at < ?", now);
  await run(
    "INSERT INTO pending_signups (token_hash, email, name, password_hash, terms_accepted_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    hashToken(token), p.email, p.name, p.password_hash, p.terms_accepted_at, now + ttlMs,
  );
  return token;
}

export async function pendingSignupIsLive(token: string): Promise<boolean> {
  if (!looksLikeToken(token)) return false;
  return Boolean(await get("SELECT 1 AS ok FROM pending_signups WHERE token_hash = ? AND expires_at > ?", hashToken(token), Date.now()));
}

/** A sign-up's details without using its link up (to check the password first). */
export async function peekPendingSignup(token: string): Promise<PendingSignup | undefined> {
  if (!looksLikeToken(token)) return undefined;
  return get<PendingSignup>(
    "SELECT email, name, password_hash, terms_accepted_at FROM pending_signups WHERE token_hash = ? AND expires_at > ?",
    hashToken(token), Date.now(),
  );
}

/** Uses up a sign-up's link: its details, or null if the link is wrong, expired or already used. */
export async function takePendingSignup(token: string): Promise<PendingSignup | null> {
  if (!looksLikeToken(token)) return null;
  const hash = hashToken(token);
  const row = await get<PendingSignup>(
    "SELECT email, name, password_hash, terms_accepted_at FROM pending_signups WHERE token_hash = ? AND expires_at > ?",
    hash, Date.now(),
  );
  if (!row) return null;
  // Only the request that deletes the row gets it, so two clicks at once can't both use it.
  const { changes } = await run("DELETE FROM pending_signups WHERE token_hash = ?", hash);
  return changes ? row : null;
}

/** Once an address has an account, its other waiting sign-ups (perhaps someone else's) are void. */
export const dropPendingSignups = (email: string) => run("DELETE FROM pending_signups WHERE email = ?", email);
