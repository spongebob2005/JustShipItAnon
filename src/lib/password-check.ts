import { get } from "./db";
import { NO_PASSWORD, PasswordChecksBusy, verifyPassword } from "./password";
import { consume, type Limit, reset, waitMessage } from "./rate-limit";

/** Wrong "current password" guesses, per account, so a stolen session can't brute-force the password. */
export const PASSWORD_CHECKS_PER_USER: Limit = { limit: 8, windowMs: 15 * 60_000 };

/** True when the account has a password (Google-only accounts don't). */
export async function hasPassword(userId: number) {
  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", userId);
  return Boolean(row && row.password_hash !== NO_PASSWORD);
}

/**
 * Step-up check for sensitive changes (two-step, payment details): the form's `password` field must be
 * the account's current password, so a stolen session alone isn't enough. Returns an error message, or
 * null when it matches. Not a server action: only call it from one, with the signed-in user's id.
 */
export async function checkCurrentPassword(userId: number, formData: FormData): Promise<string | null> {
  const password = String(formData.get("password") ?? "");
  if (!password) return "Enter your current password.";
  const checkKey = `pwcheck:${userId}`;
  const wait = await consume([[checkKey, PASSWORD_CHECKS_PER_USER]]);
  if (wait) return waitMessage(wait);
  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", userId);
  try {
    if (!row || row.password_hash === NO_PASSWORD || !(await verifyPassword(password, row.password_hash))) return "Current password is wrong.";
  } catch (e) {
    if (e instanceof PasswordChecksBusy) return "The server is busy. Try again in a few seconds.";
    throw e;
  }
  await reset(checkKey);
  return null;
}
