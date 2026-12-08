"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import fs from "node:fs";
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
import { get, INITIAL_PASSWORDS_FILE, run, usingTurso } from "@/lib/db";
import { clientIp, hit, hitAll, type Limit, longestWait, reset, retryAfter, waitMessage } from "@/lib/rate-limit";
import { hashPassword, hashPasswordSync, MAX_PASSWORD_LENGTH, needsRehash, NO_PASSWORD, PasswordChecksBusy, verifyPassword } from "@/lib/password";
import { safeRedirectPath } from "@/lib/security";
import type { FormState, Role } from "@/lib/types";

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
// Wrong "current password" guesses on /account, so a stolen session can't brute-force its way to a password change.
const PASSWORD_CHECKS_PER_USER: Limit = { limit: 8, windowMs: 15 * 60_000 };

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().slice(0, 200);
  const password = String(formData.get("password") ?? "").slice(0, MAX_PASSWORD_LENGTH);
  if (!email || !password) return { error: "Enter your email and password.", fields: { email } };

  const user = await get<{ id: number; password_hash: string; role: Role; must_change_password: number }>(
    "SELECT id, password_hash, role, must_change_password FROM users WHERE email = ?",
    email,
  );
  const device = await currentDeviceHash();
  const ip = await clientIp();
  const counterKey =
    user && (await isTrustedDevice(device, user.id))
      ? `login:device:${device}:${user.id}`
      : `login:acct:${email.toLowerCase()}`;
  const counter: [string, Limit] = [counterKey, counterKey.startsWith("login:device:") ? LOGIN_PER_TRUSTED_DEVICE : LOGIN_PER_ACCOUNT];
  const limits: [string | null, Limit][] = [counter, [ip && `login:ip:${ip}`, LOGIN_PER_IP]];
  const wait = await longestWait(limits);
  if (wait) return { error: waitMessage(wait), fields: { email } };

  let ok: boolean;
  try {
    // Unknown emails and Google-only accounts still cost a full hash, so timing doesn't reveal which is which.
    const usable = user && user.password_hash !== NO_PASSWORD;
    ok = (await verifyPassword(password, usable ? user.password_hash : DUMMY_HASH)) && Boolean(usable);
  } catch (e) {
    if (e instanceof PasswordChecksBusy) return { error: "Lots of sign-ins right now. Try again in a few seconds.", fields: { email } };
    throw e;
  }
  if (!user || !ok) {
    await hitAll(limits);
    return { error: "That email and password don't match.", fields: { email } };
  }
  // Upgrade older (bcrypt) hashes now that we have the password.
  if (needsRehash(user.password_hash)) await run("UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(password), user.id);

  await reset(counterKey);
  await createSession(user.id);
  await trustThisDevice(user.id);
  if (user.must_change_password) redirect(PASSWORD_SETUP_PATH);
  redirect(safeRedirectPath(formData.get("next"), homeFor(user.role)));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

const PasswordChange = z
  .object({
    // Empty for accounts that only sign in with Google: they have no current password.
    current: z.string().default(""),
    next: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(MAX_PASSWORD_LENGTH, `New password is too long (${MAX_PASSWORD_LENGTH} characters at most).`),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: "New passwords don't match." });

export async function changePassword(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser(undefined, { allowTemporaryPassword: true });
  const parsed = PasswordChange.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const checkKey = `pwcheck:${user.id}`;
  const wait = await retryAfter(checkKey, PASSWORD_CHECKS_PER_USER);
  if (wait) return { error: waitMessage(wait) };

  const row = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  // A Google-only account sets its first password without one (signing in with Google proved who they are).
  const settingFirstPassword = row?.password_hash === NO_PASSWORD;
  if (!settingFirstPassword && !parsed.data.current) return { error: "Enter your current password." };
  let matches: boolean;
  try {
    matches = settingFirstPassword || (!!row && (await verifyPassword(parsed.data.current, row.password_hash)));
  } catch (e) {
    if (e instanceof PasswordChecksBusy) return { error: "The server is busy. Try again in a few seconds." };
    throw e;
  }
  if (!matches) {
    await hit(checkKey, PASSWORD_CHECKS_PER_USER);
    return { error: "Current password is wrong." };
  }
  await reset(checkKey);
  if (parsed.data.next === parsed.data.current) return { error: "Choose a password different from your current one." };

  await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", await hashPassword(parsed.data.next), user.id);
  // The first-run password file has done its job once the studio has its own password.
  // (Local installs only: with Turso there's no such file, and the filesystem may be read-only.)
  if (user.role === "admin" && !usingTurso()) fs.rmSync(INITIAL_PASSWORDS_FILE, { force: true });
  // Sign out every other device (anyone holding an old session loses it) and give this browser a fresh session.
  await endAllSessions(user.id);
  await createSession(user.id);
  if (user.must_change_password) redirect(homeFor(user.role));
  if (settingFirstPassword) return { ok: true, message: "Password set. You can now sign in with your email and password, or with Google." };
  return { ok: true, message: "Password updated. Every other device has been signed out." };
}

// Same limits as when the studio creates a client (actions/clients.ts).
const Profile = z.object({
  name: z.string().trim().min(1, "Name can't be empty.").max(120, "Name is too long (120 characters at most)."),
  company: z.string().trim().max(160, "Company is too long (160 characters at most).").optional(),
});

export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser(undefined, { allowTemporaryPassword: true });
  const parsed = Profile.safeParse({ name: formData.get("name") ?? "", company: formData.get("company") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, company } = parsed.data;
  await run("UPDATE users SET name = ?, company = ? WHERE id = ?", name, company || null, user.id);
  return { ok: true, message: "Profile saved." };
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
