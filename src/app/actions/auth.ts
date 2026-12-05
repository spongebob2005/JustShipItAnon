"use server";

import { compare, hash, hashSync } from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, destroySession, homeFor, requireUser } from "@/lib/auth";
import { get, run } from "@/lib/db";
import { clientIp, hit, type Limit, reset, retryAfter, waitMessage } from "@/lib/rate-limit";
import { safeRedirectPath } from "@/lib/security";
import type { FormState, Role } from "@/lib/types";

// Hash of a random string; compared against when the email is unknown so timing doesn't leak which emails exist.
const DUMMY_HASH = hashSync("timing-equalizer-not-a-password", 10);

// Brute-force throttling: failed logins per account (stops slow, distributed guessing of one password)
// and per IP (stops one source spraying many accounts). A successful login clears the account's count.
const LOGIN_PER_ACCOUNT: Limit = { limit: 8, windowMs: 15 * 60_000 };
const LOGIN_PER_IP: Limit = { limit: 30, windowMs: 15 * 60_000 };

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().slice(0, 200);
  const password = String(formData.get("password") ?? "").slice(0, 200);
  if (!email || !password) return { error: "Enter your email and password.", fields: { email } };

  const accountKey = `login:acct:${email.toLowerCase()}`;
  const ipKey = `login:ip:${await clientIp()}`;
  const wait = Math.max(retryAfter(accountKey, LOGIN_PER_ACCOUNT), retryAfter(ipKey, LOGIN_PER_IP));
  if (wait) return { error: waitMessage(wait), fields: { email } };

  const user = get<{ id: number; password_hash: string; role: Role }>(
    "SELECT id, password_hash, role FROM users WHERE email = ?",
    email,
  );
  const ok = await compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) {
    hit(accountKey, LOGIN_PER_ACCOUNT);
    hit(ipKey, LOGIN_PER_IP);
    return { error: "That email and password don't match.", fields: { email } };
  }

  reset(accountKey);
  await createSession(user.id);
  redirect(safeRedirectPath(formData.get("next"), homeFor(user.role)));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

const PasswordChange = z
  .object({
    current: z.string().min(1, "Enter your current password."),
    next: z.string().min(8, "New password must be at least 8 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: "New passwords don't match." });

export async function changePassword(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = PasswordChange.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const row = get<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  if (!row || !(await compare(parsed.data.current, row.password_hash))) return { error: "Current password is wrong." };

  run("UPDATE users SET password_hash = ? WHERE id = ?", await hash(parsed.data.next, 10), user.id);
  return { ok: true, message: "Password updated." };
}

export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const company = String(formData.get("company") ?? "").trim();
  if (!name) return { error: "Name can't be empty." };
  run("UPDATE users SET name = ?, company = ? WHERE id = ?", name, company || null, user.id);
  return { ok: true, message: "Profile saved." };
}
