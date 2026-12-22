"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sendResetLink } from "@/lib/account-email";
import { endAllSessions } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { hashPassword, MAX_PASSWORD_LENGTH } from "@/lib/password";
import { clientIp, consume, type Limit, reset, waitMessage } from "@/lib/rate-limit";
import { consumeToken, tokenIsLive } from "@/lib/tokens";
import type { FormState } from "@/lib/types";

const HOUR = 60 * 60_000;
// Each request emails the address, so this caps what a stranger can send to someone's inbox.
const RESETS_PER_EMAIL: Limit = { limit: 3, windowMs: HOUR };
const RESETS_PER_IP: Limit = { limit: 10, windowMs: HOUR };
const RESETS_IF_NO_IP: Limit = { limit: 100, windowMs: HOUR };

/** Same reply whether or not the address has an account, so this form can't be used to look accounts up. */
const SENT = "If that email has an account, a link to choose a new password is on its way. It works for one hour.";
const DEAD_LINK = "This link has expired or was already used. Ask for a new one.";

/** "Forgot password": emails a reset link if the address has an account. */
export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().slice(0, 200);
  if (!email) return { error: "Enter your email." };
  const ip = await clientIp();
  const wait = await consume([
    [`reset:email:${email.toLowerCase()}`, RESETS_PER_EMAIL],
    ip ? [`reset:ip:${ip}`, RESETS_PER_IP] : ["reset:all", RESETS_IF_NO_IP],
  ]);
  if (wait) return { error: waitMessage(wait), fields: { email } };
  const user = await get<{ id: number; email: string; name: string }>("SELECT id, email, name FROM users WHERE email = ?", email);
  // Sent after the reply, so how long the reply takes doesn't say whether the account exists.
  if (user) after(() => sendResetLink(user));
  return { ok: true, message: SENT };
}

const NewPassword = z
  .object({
    password: z
      .string()
      .min(8, "Choose a password of at least 8 characters.")
      .max(MAX_PASSWORD_LENGTH, `That password is too long (${MAX_PASSWORD_LENGTH} characters at most).`),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The two passwords don't match." });

/** The form a reset link opens: sets the new password, then signs the account out everywhere. */
export async function resetPassword(_: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const parsed = NewPassword.safeParse({ password: formData.get("password") ?? "", confirm: formData.get("confirm") ?? "" });
  // A typo keeps the link usable: it's only used up once the new password is actually saved.
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!(await tokenIsLive(token, "reset"))) return { error: DEAD_LINK };
  const passwordHash = await hashPassword(parsed.data.password);
  const userId = await consumeToken(token, "reset");
  if (!userId) return { error: DEAD_LINK };

  // The link came to their inbox, so the address is confirmed too.
  await run(
    `UPDATE users SET password_hash = ?, must_change_password = 0, password_reset_required = 0,
            email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?`,
    passwordHash, Date.now(), userId,
  );
  await endAllSessions(userId);
  await run("DELETE FROM login_challenges WHERE user_id = ?", userId);
  await run("DELETE FROM email_tokens WHERE user_id = ? AND purpose = 'reset'", userId);
  // A contact email someone else asked for while they held the account doesn't survive the reset.
  await run("DELETE FROM contact_confirmations WHERE user_id = ?", userId);
  // Nor does a Google account connected under another address (whoever held the session could have
  // connected their own). One with the account's own address reconnects itself at the next Google sign-in.
  await run("UPDATE users SET google_sub = NULL, google_email = NULL WHERE id = ? AND google_sub IS NOT NULL AND (google_email IS NULL OR lower(google_email) != lower(email))", userId);
  const row = await get<{ email: string }>("SELECT email FROM users WHERE id = ?", userId);
  // Failed sign-ins before the reset shouldn't keep the owner out with their new password.
  if (row) await reset(`login:acct:${row.email.toLowerCase()}`);
  // Not signed in from here: an account with two-step on still needs its code.
  redirect("/login?reset=1");
}
