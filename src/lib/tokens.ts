import crypto from "node:crypto";
import { get, run } from "./db";

/**
 * Single-use links sent by email: confirming an address ("verify") or choosing a new password ("reset").
 * Only a hash of each token is stored, so a copy of the database can't be turned into working links.
 */
export type TokenPurpose = "verify" | "reset";

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
/** A new random link token (256 bits, URL-safe) and the hash that is stored instead of it. */
export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const hashToken = sha256;
/** Shape check before any lookup: every token here is 43 URL-safe characters. */
export const looksLikeToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);

/** A new link token for this account. Earlier unused ones for the same purpose stop working. */
export async function issueToken(userId: number, purpose: TokenPurpose, ttlMs: number): Promise<string> {
  const token = newToken();
  const now = Date.now();
  await run("DELETE FROM email_tokens WHERE (user_id = ? AND purpose = ?) OR expires_at < ?", userId, purpose, now);
  await run("INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES (?, ?, ?, ?)", sha256(token), userId, purpose, now + ttlMs);
  return token;
}

/** Uses a token up: the account it belongs to, or null if it's wrong, expired or already used. */
export async function consumeToken(token: string, purpose: TokenPurpose): Promise<number | null> {
  if (!looksLikeToken(token)) return null;
  const hash = sha256(token);
  const row = await get<{ user_id: number }>(
    "SELECT user_id FROM email_tokens WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?",
    hash, purpose, Date.now(),
  );
  if (!row) return null;
  // Only the request that flips used_at gets the account, so two clicks at once can't both use it.
  const { changes } = await run("UPDATE email_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL", Date.now(), hash);
  return changes ? row.user_id : null;
}

/** Is this token still usable? For showing the right page before the person confirms. */
export async function tokenIsLive(token: string, purpose: TokenPurpose): Promise<boolean> {
  if (!looksLikeToken(token)) return false;
  return Boolean(
    await get("SELECT 1 AS ok FROM email_tokens WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?", sha256(token), purpose, Date.now()),
  );
}
