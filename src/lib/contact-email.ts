import { get } from "./db";
import { hashToken, looksLikeToken } from "./tokens";

/** Is this contact-confirmation link still usable? For showing the right page before the click. */
export async function contactLinkIsLive(token: string) {
  if (!looksLikeToken(token)) return false;
  return Boolean(await get("SELECT 1 AS ok FROM contact_confirmations WHERE token_hash = ? AND expires_at > ?", hashToken(token), Date.now()));
}

/** The contact email waiting for confirmation, if any. */
export async function pendingContactEmail(userId: number) {
  return (
    await get<{ email: string }>("SELECT email FROM contact_confirmations WHERE user_id = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1", userId, Date.now())
  )?.email ?? null;
}
