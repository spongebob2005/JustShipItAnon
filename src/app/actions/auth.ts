"use server";

import { landingFor } from "@/lib/requests";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { mentionsPlatform, PLATFORM_NAME_ERROR, plainName } from "@/lib/names";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import {
  createSession,
  currentDeviceHash,
  destroySession,
  endAllSessions,
  homeFor,
  isTrustedDevice,
  PASSWORD_SETUP_PATH,
  requireUser,
  trustThisDevice,
} from "@/lib/auth";
import { sendResetLink } from "@/lib/account-email";
import { get, run } from "@/lib/db";
import { clientIp, consume, type Limit, refund, reset, waitMessage } from "@/lib/rate-limit";
import { hashPassword, hashPasswordSync, MAX_PASSWORD_LENGTH, needsRehash, NO_PASSWORD, PasswordChecksBusy, verifyPassword } from "@/lib/password";
import { checkCurrentPassword, hasPassword, PASSWORD_CHECKS_PER_USER } from "@/lib/password-check";
import { safeRedirectPath } from "@/lib/security";
import { newTotpSecret, verifyTotp } from "@/lib/totp";
import type { FormState } from "@/lib/types";

// Hash of a random string; compared against when the email is unknown so timing doesn't leak which emails exist.
const DUMMY_HASH = hashPasswordSync("timing-equalizer-not-a-password");

// Brute-force throttling. Failed logins are counted per account, but separately for browsers the user
// has logged in from before (trusted devices) and for everywhere else. Someone guessing a password
// from their own machine only locks the "everywhere else" counter, so the real user can still log in
// from their usual browser. Plus a per-IP limit when the IP is known (see clientIp).
// A successful login clears the counter it used.
const LOGIN_PER_ACCOUNT: Limit = { limit: 8, windowMs: 15 * 60_000 };
const LOGIN_PER_TRUSTED_DEVICE: Limit = { limit: 8, windowMs: 15 * 60_000 };
const LOGIN_PER_IP: Limit = { limit: 30, windowMs: 15 * 60_000 };
// Wrong authenticator-app codes, per account: 5 in 15 minutes is far below the 1-in-a-million odds of a guess.
const CODE_CHECKS_PER_USER: Limit = { limit: 5, windowMs: 15 * 60_000 };
// Set-password links sent by sign-in attempts on an account that has no password yet (shares the Forgot password counter).
const RESET_LINKS_ON_SIGN_IN: Limit = { limit: 3, windowMs: 60 * 60_000 };
// A sign-in waiting for its code lasts 5 minutes and allows 5 tries.
const CHALLENGE_MS = 5 * 60_000;
const CHALLENGE_TRIES = 5;
const CHALLENGE_COOKIE = "jsia_2fa";
const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  if (formData.has("code")) return finishWithCode(formData);
  const email = String(formData.get("email") ?? "").trim().slice(0, 200);
  const password = String(formData.get("password") ?? "").slice(0, MAX_PASSWORD_LENGTH);
  if (!email || !password) return { error: "Enter your email and password.", fields: { email } };

  const user = await get<SignInAccount & { password_hash: string; totp_secret: string | null; email: string; name: string; password_reset_required: number }>(
    "SELECT id, email, name, password_hash, is_developer, must_change_password, password_reset_required, totp_secret FROM users WHERE email = ?",
    email,
  );
  const device = await currentDeviceHash();
  const ip = await clientIp();
  // Always one trusted-device lookup, account or not, so timing doesn't reveal which emails exist.
  const trusted = await isTrustedDevice(device, user?.id ?? 0);
  const counterKey = user && trusted ? `login:device:${device}:${user.id}` : `login:acct:${email.toLowerCase()}`;
  const ipKey = ip && `login:ip:${ip}`;
  // Counted before the password is checked, so a burst of parallel guesses can't all slip under the limit.
  const wait = await consume([
    [counterKey, user && trusted ? LOGIN_PER_TRUSTED_DEVICE : LOGIN_PER_ACCOUNT],
    [ipKey, LOGIN_PER_IP],
  ]);
  if (wait) return { error: waitMessage(wait), fields: { email } };

  let ok: boolean;
  try {
    // Unknown emails and Google-only accounts still cost a full hash, so timing doesn't reveal which is which.
    const usable = user && user.password_hash !== NO_PASSWORD;
    ok = (await verifyPassword(password, usable ? user.password_hash : DUMMY_HASH)) && Boolean(usable);
  } catch (e) {
    if (e instanceof PasswordChecksBusy) {
      // Turned away unchecked: don't hold it against the account.
      await refund(counterKey);
      await refund(ipKey);
      return { error: "Lots of sign-ins right now. Try again in a few seconds.", fields: { email } };
    }
    throw e;
  }
  if (!user || !ok) {
    // An account with no password yet (the platform upgrade retired one the studio had issued): the
    // first sign-in attempt emails a link to choose one. The reply stays the same as any wrong password.
    if (user?.password_reset_required && user.password_hash === NO_PASSWORD) {
      const mailKey = `reset:email:${user.email.toLowerCase()}`;
      if (!(await consume([[mailKey, RESET_LINKS_ON_SIGN_IN]]))) after(() => sendResetLink(user));
    }
    return { error: "That email and password don't match.", fields: { email } };
  }
  // The right password: this attempt shouldn't count against the account or a shared IP.
  await reset(counterKey);
  await refund(ipKey);
  // Upgrade older (bcrypt) hashes now that we have the password.
  if (needsRehash(user.password_hash)) await run("UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(password), user.id);

  if (user.totp_secret) {
    // Password right; now the authenticator-app code. Nothing is signed in until that's right too.
    const token = crypto.randomBytes(32).toString("base64url");
    await run("DELETE FROM login_challenges WHERE expires_at < ? OR user_id = ?", Date.now(), user.id);
    await run("INSERT INTO login_challenges (token_hash, user_id, expires_at) VALUES (?, ?, ?)", sha256(token), user.id, Date.now() + CHALLENGE_MS);
    (await cookies()).set(CHALLENGE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: CHALLENGE_MS / 1000,
    });
    return { step: "code", fields: { email } };
  }
  await startSignedInSession(user, formData);
}

type SignInAccount = { id: number; is_developer: number; must_change_password: number };

/** Signs the user in on this browser and sends them on (to set a password first, if theirs is temporary). */
async function startSignedInSession(user: SignInAccount, formData: FormData): Promise<never> {
  await createSession(user.id);
  await trustThisDevice(user.id);
  if (user.must_change_password) redirect(PASSWORD_SETUP_PATH);
  redirect(safeRedirectPath(formData.get("next"), "") || (await landingFor(user)));
}

/** Second step of a two-step sign-in: the 6-digit code from the authenticator app. */
async function finishWithCode(formData: FormData): Promise<FormState> {
  const jar = await cookies();
  const token = jar.get(CHALLENGE_COOKIE)?.value;
  const expired: FormState = { error: "That sign-in timed out. Enter your email and password again." };
  if (!token) return expired;
  const challenge = await get<{ user_id: number; attempts: number }>(
    "SELECT user_id, attempts FROM login_challenges WHERE token_hash = ? AND expires_at > ?",
    sha256(token), Date.now(),
  );
  if (!challenge) {
    jar.delete(CHALLENGE_COOKIE);
    return expired;
  }
  const user = await get<SignInAccount & { totp_secret: string | null; totp_last_step: number | null }>(
    "SELECT id, is_developer, must_change_password, totp_secret, totp_last_step FROM users WHERE id = ?",
    challenge.user_id,
  );
  if (!user?.totp_secret) return expired;

  const codeKey = `2fa:user:${user.id}`;
  const wait = await consume([[codeKey, CODE_CHECKS_PER_USER]]);
  if (wait) return { error: waitMessage(wait), step: "code" };
  const { changes } = await run(
    "UPDATE login_challenges SET attempts = attempts + 1 WHERE token_hash = ? AND attempts < ?",
    sha256(token), CHALLENGE_TRIES,
  );
  if (!changes) {
    await run("DELETE FROM login_challenges WHERE token_hash = ?", sha256(token));
    jar.delete(CHALLENGE_COOKIE);
    return { error: "Too many wrong codes. Enter your email and password again." };
  }

  const step = verifyTotp(user.totp_secret, String(formData.get("code") ?? ""), user.totp_last_step);
  // Recorded only if no other request used this or a later code first: each code signs in once.
  const used =
    step !== null &&
    (await run("UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)", step, user.id, step)).changes > 0;
  if (!used) return { error: "That code didn't work. Check the app and try the current code.", step: "code" };

  await reset(codeKey);
  await run("DELETE FROM login_challenges WHERE token_hash = ?", sha256(token));
  jar.delete(CHALLENGE_COOKIE);
  return startSignedInSession(user, formData);
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

const PasswordChange = z
  .object({
    current: z.string().default(""),
    next: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(MAX_PASSWORD_LENGTH, `New password is too long (${MAX_PASSWORD_LENGTH} characters at most).`),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: "New passwords don't match." });

export async function changePassword(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser(undefined, { allowTemporaryPassword: true, allowUnverified: true });
  const parsed = PasswordChange.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const checkKey = `pwcheck:${user.id}`;
  const wait = await consume([[checkKey, PASSWORD_CHECKS_PER_USER]]);
  if (wait) return { error: waitMessage(wait) };

  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  // A Google-only account has no password to check, and a session alone isn't proof enough to give it
  // one (that password then unlocks payment-detail changes), so its first password comes by email link.
  if (!row || row.password_hash === NO_PASSWORD) return { error: "Use “Email me a link” to set your first password." };
  if (!parsed.data.current) return { error: "Enter your current password." };
  let matches: boolean;
  try {
    matches = await verifyPassword(parsed.data.current, row.password_hash);
  } catch (e) {
    if (e instanceof PasswordChecksBusy) return { error: "The server is busy. Try again in a few seconds." };
    throw e;
  }
  if (!matches) return { error: "Current password is wrong." };
  await reset(checkKey);
  if (parsed.data.next === parsed.data.current) return { error: "Choose a password different from your current one." };

  await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", await hashPassword(parsed.data.next), user.id);
  // Sign out every other device (anyone holding an old session loses it) and give this browser a fresh session.
  await endAllSessions(user.id);
  await run("DELETE FROM contact_confirmations WHERE user_id = ?", user.id);
  // Changing the password is also how someone locks out a person who had their session, so a Google
  // account connected under another address goes too (one with the account's own address reconnects itself).
  const { changes: googleRemoved } = await run("UPDATE users SET google_sub = NULL, google_email = NULL WHERE id = ? AND google_sub IS NOT NULL AND (google_email IS NULL OR lower(google_email) != lower(email))", user.id);
  await createSession(user.id);
  if (user.must_change_password) redirect(homeFor(user));
  if (googleRemoved) return { ok: true, message: "Password updated. Every other device has been signed out, and Google sign-in was disconnected: connect it again below if it was yours." };
  return { ok: true, message: "Password updated. Every other device has been signed out." };
}

const Profile = z.object({
  name: z.string().trim().min(1, "Name can't be empty.").max(120, "Name is too long (120 characters at most).")
    .transform(plainName)
    .refine((v) => v.length > 0 && !mentionsPlatform(v), PLATFORM_NAME_ERROR),
  company: z.string().trim().max(160, "Company is too long (160 characters at most).").optional(),
});

export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser(undefined, { allowTemporaryPassword: true, allowUnverified: true });
  const parsed = Profile.safeParse({ name: formData.get("name") ?? "", company: formData.get("company") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, company } = parsed.data;
  await run("UPDATE users SET name = ?, company = ? WHERE id = ?", name, company || null, user.id);
  return { ok: true, message: "Profile saved." };
}

/** Google-only accounts get their first password through a link to their sign-in address. */
export async function emailSetPasswordLink(): Promise<FormState> {
  const user = await requireUser();
  if (await hasPassword(user.id)) return { error: "This account already has a password: change it above." };
  if (await consume([[`reset:email:${user.email.toLowerCase()}`, RESET_LINKS_ON_SIGN_IN]])) {
    return { error: "We've sent several links in the last hour. Use the newest one, or try again later." };
  }
  after(() => sendResetLink(user));
  return { ok: true, message: `We sent a link to ${user.email}. It works once, for an hour.` };
}

/** Disconnects Google from this account. Only with a password set, so nobody is locked out. */
export async function unlinkGoogle(): Promise<FormState> {
  const user = await requireUser();
  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  if (!row || row.password_hash === NO_PASSWORD) return { error: "Set a password first, so you can still sign in without Google." };
  await run("UPDATE users SET google_sub = NULL, google_email = NULL WHERE id = ?", user.id);
  revalidatePath("/account");
  return { ok: true, message: "Google disconnected. Sign in with your email and password from now on." };
}

/* ---------------- two-step sign-in (any account) ---------------- */

const codeField = (formData: FormData) => String(formData.get("code") ?? "");

// Two-step changes need the current password too (checkCurrentPassword), so a stolen session alone can't
// put the attacker's authenticator on the account (locking the owner out) or take two-step off.

/** After a two-step change: sign out every other device and drop half-finished sign-ins; this browser gets a fresh session. */
async function restartSessions(user: { id: number }) {
  await endAllSessions(user.id);
  await run("DELETE FROM login_challenges WHERE user_id = ?", user.id);
  await createSession(user.id);
}

/** Starts setting up an authenticator app: a fresh secret, shown on Account as a QR code until confirmed. */
export async function startTwoStep(): Promise<FormState> {
  const user = await requireUser();
  await run("UPDATE users SET totp_pending = ? WHERE id = ?", newTotpSecret(), user.id);
  revalidatePath("/account");
  return { ok: true };
}

/** Finishes setup once the app shows a working code, so nobody is locked out by a mis-scanned QR code. */
export async function confirmTwoStep(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const passwordError = await checkCurrentPassword(user.id, formData);
  if (passwordError) return { error: passwordError };
  const wait = await consume([[`2fa:user:${user.id}`, CODE_CHECKS_PER_USER]]);
  if (wait) return { error: waitMessage(wait) };
  const row = await get<{ totp_pending: string | null }>("SELECT totp_pending FROM users WHERE id = ?", user.id);
  if (!row?.totp_pending) return { error: "Start the setup again." };
  const step = verifyTotp(row.totp_pending, codeField(formData), null);
  if (step === null) return { error: "That code didn't work. Check the app shows JustShipItAnon and try the current code." };
  await run("UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last_step = ? WHERE id = ?", step, user.id);
  await reset(`2fa:user:${user.id}`);
  await restartSessions(user);
  revalidatePath("/account");
  return { ok: true, message: "Two-step sign-in is on, and every other device has been signed out. You'll need a code from the app every time you sign in." };
}

/** Turns two-step sign-in off; needs the password and a current code, so a stolen session alone can't. */
export async function disableTwoStep(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const passwordError = await checkCurrentPassword(user.id, formData);
  if (passwordError) return { error: passwordError };
  const wait = await consume([[`2fa:user:${user.id}`, CODE_CHECKS_PER_USER]]);
  if (wait) return { error: waitMessage(wait) };
  const row = await get<{ totp_secret: string | null; totp_last_step: number | null }>(
    "SELECT totp_secret, totp_last_step FROM users WHERE id = ?",
    user.id,
  );
  if (!row?.totp_secret) return { error: "Two-step sign-in is already off." };
  if (verifyTotp(row.totp_secret, codeField(formData), row.totp_last_step) === null) return { error: "That code didn't work." };
  await run("UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL WHERE id = ?", user.id);
  await reset(`2fa:user:${user.id}`);
  await restartSessions(user);
  revalidatePath("/account");
  return { ok: true, message: "Two-step sign-in is off." };
}
