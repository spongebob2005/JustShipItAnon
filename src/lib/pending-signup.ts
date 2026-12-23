import { get, run } from "./db";
import { hashToken, looksLikeToken, newToken } from "./tokens";

/**
 * A sign-up becomes an account only when its emailed link is used. Until then it is a pending row:
 * name, email, password hash, terms acceptance and which kind of account, keyed by the link's hash.
 * `draft_hash`: a project brief (request_drafts) to send once the account exists.
 */
export type PendingSignup = {
  email: string; name: string; password_hash: string; terms_accepted_at: number; is_developer: 0 | 1; draft_hash: string | null;
};
const COLUMNS = "email, name, password_hash, terms_accepted_at, is_developer, draft_hash";

/** Stores a sign-up and returns the token for its confirmation link. */
export async function createPendingSignup(p: PendingSignup, ttlMs: number): Promise<string> {
  const token = newToken();
  const now = Date.now();
  await run("DELETE FROM pending_signups WHERE expires_at < ?", now);
  await run(
    "INSERT INTO pending_signups (token_hash, email, name, password_hash, terms_accepted_at, is_developer, draft_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    hashToken(token), p.email, p.name, p.password_hash, p.terms_accepted_at, p.is_developer, p.draft_hash, now + ttlMs,
  );
  return token;
}

/** A sign-up's details without using its link up (to check the password first). */
export async function peekPendingSignup(token: string): Promise<PendingSignup | undefined> {
  if (!looksLikeToken(token)) return undefined;
  return get<PendingSignup>(
    `SELECT ${COLUMNS} FROM pending_signups WHERE token_hash = ? AND expires_at > ?`,
    hashToken(token), Date.now(),
  );
}

/** Uses up a sign-up's link: its details, or null if the link is wrong, expired or already used. */
export async function takePendingSignup(token: string): Promise<PendingSignup | null> {
  if (!looksLikeToken(token)) return null;
  const hash = hashToken(token);
  const row = await get<PendingSignup>(
    `SELECT ${COLUMNS} FROM pending_signups WHERE token_hash = ? AND expires_at > ?`,
    hash, Date.now(),
  );
  if (!row) return null;
  // Only the request that deletes the row gets it, so two clicks at once can't both use it.
  const { changes } = await run("DELETE FROM pending_signups WHERE token_hash = ?", hash);
  return changes ? row : null;
}

/** Once an address has an account, its other waiting sign-ups (perhaps someone else's) are void. */
export const dropPendingSignups = (email: string) => run("DELETE FROM pending_signups WHERE email = ?", email);
