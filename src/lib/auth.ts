import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { get, run } from "./db";
import type { Area, User } from "./types";

export const SESSION_COOKIE = "jsia_session";
const SESSION_DAYS = 30;

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

// 32 symbols with no look-alikes (no i, l, o, u), so each random byte maps to one evenly (256 = 8 × 32).
const PASSWORD_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

/**
 * Temporary password handed to a new or reset client, e.g. "7kq2-m9xa-c4tp-h83n": 80 random bits,
 * easy to read out or retype. The user must replace it at first login (must_change_password).
 */
export function generatePassword() {
  const chars = [...crypto.randomBytes(16)].map((b) => PASSWORD_ALPHABET[b & 31]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

/** Why this browser's last sign-in was refused, for the sign-in page. */
export const SUSPENDED_COOKIE = "jsia_suspended";

/** Signs this browser in. Every way of signing in ends here, so this is also where a suspended account is refused. */
export async function createSession(userId: number) {
  const held = await get<{ reason: string | null }>("SELECT suspended_reason AS reason FROM users WHERE id = ? AND suspended_at IS NOT NULL", userId);
  if (held) {
    (await cookies()).set(SUSPENDED_COOKIE, (held.reason ?? "").slice(0, 500), {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/login", maxAge: 5 * 60,
    });
    redirect("/login?error=suspended");
  }
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  await run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", sha256(token), userId, expires);
  await run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expires),
  });
}

/** Ends every session a user has, on every device. */
export async function endAllSessions(userId: number) {
  await run("DELETE FROM sessions WHERE user_id = ?", userId);
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", sha256(token));
  jar.delete(SESSION_COOKIE);
}

export const getUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const user = await get<User>(
    `SELECT u.id, u.email, u.name, u.company, u.created_at, u.is_developer, (u.email_verified_at IS NOT NULL) AS email_verified,
            u.must_change_password, u.google_email,
            (u.password_hash LIKE 'scrypt$%' OR u.password_hash LIKE '$2%') AS has_password,
            (u.totp_secret IS NOT NULL) AS two_step
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.suspended_at IS NULL`,
    sha256(token),
    Date.now(),
  );
  return user ?? null;
});

/** Where an account lands after signing in: the developer area if it has one, else the client portal. */
export const homeFor = (user: Pick<User, "is_developer">): "/studio" | "/portal" => (user.is_developer ? "/studio" : "/portal");

/** Where an account goes until it has confirmed its email address. */
export const VERIFY_PATH = "/verify";

/** Where a user with a temporary password is sent until they choose their own. */
export const PASSWORD_SETUP_PATH = "/account?setup=1";

/**
 * Use in pages, layouts and every server action. Strangers go to /login. Accounts that haven't
 * confirmed their email go to /verify, and accounts on a temporary password set their own first;
 * only the pages that deal with those pass `allowUnverified` / `allowTemporaryPassword`.
 *
 * The studio area (a developer's own work) needs the developer side turned on; anyone else is sent
 * to the portal. Which projects someone may touch is checked separately (queries.ts: ownedProject).
 */
export async function requireUser(
  area?: Area,
  { allowTemporaryPassword = false, allowUnverified = false }: { allowTemporaryPassword?: boolean; allowUnverified?: boolean } = {},
): Promise<User> {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.must_change_password && !allowTemporaryPassword) redirect(PASSWORD_SETUP_PATH);
  if (!user.email_verified && !allowUnverified) redirect(VERIFY_PATH);
  if (area === "studio" && !user.is_developer) redirect("/portal");
  return user;
}

/* ---------------- trusted devices ---------------- */

const DEVICE_COOKIE = "jsia_device";
const DEVICE_DAYS = 365;

/** This browser's device id (hashed), if it has one. Not a credential: it only changes which failed-login counter applies. */
export async function currentDeviceHash(): Promise<string | null> {
  const id = (await cookies()).get(DEVICE_COOKIE)?.value;
  return id && /^[A-Za-z0-9_-]{43}$/.test(id) ? sha256(id) : null;
}

/** Has this user logged in successfully from this browser before? */
export async function isTrustedDevice(deviceHash: string | null, userId: number) {
  return Boolean(deviceHash && (await get("SELECT 1 AS ok FROM trusted_devices WHERE device_hash = ? AND user_id = ?", deviceHash, userId)));
}

/** After a successful login: remember this browser for this user (and give it an id if it has none). */
export async function trustThisDevice(userId: number) {
  const jar = await cookies();
  let id = jar.get(DEVICE_COOKIE)?.value;
  if (!id || !/^[A-Za-z0-9_-]{43}$/.test(id)) id = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  await run(
    "INSERT INTO trusted_devices (device_hash, user_id, last_used_at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET last_used_at = excluded.last_used_at",
    sha256(id), userId, now,
  );
  await run("DELETE FROM trusted_devices WHERE last_used_at < ?", now - DEVICE_DAYS * 86_400_000);
  jar.set(DEVICE_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(now + DEVICE_DAYS * 86_400_000),
  });
}
