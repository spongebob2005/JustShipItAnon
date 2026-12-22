"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, getUser, requireUser, trustThisDevice } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { get, run, tx } from "@/lib/db";
import { renderEmail, sendEmail } from "@/lib/email";
import { mentionsPlatform, PLATFORM_NAME_ERROR, plainName } from "@/lib/names";
import { hashPassword, MAX_PASSWORD_LENGTH } from "@/lib/password";
import { dropPendingSignups } from "@/lib/pending-signup";
import { consume, type Limit, waitMessage } from "@/lib/rate-limit";
import { openInvite, type OpenInvite } from "@/lib/invites";
import { hashToken, newToken } from "@/lib/tokens";
import type { FormState, User } from "@/lib/types";

const DAY = 24 * 60 * 60_000;
/** How long an invite link works. */
const INVITE_TTL_MS = 7 * DAY;
// Invites email people who haven't asked for anything, so a developer's sending is capped.
const INVITES_PER_DEVELOPER: Limit = { limit: 30, windowMs: DAY };
const INVITES_PER_ADDRESS: Limit = { limit: 3, windowMs: DAY };

const DEAD_INVITE = "This invite has expired, was cancelled or was already used. Ask your developer to send a new one.";

/** Emails a new link for this developer's invite to `email`, replacing any earlier one. */
async function sendInvite(dev: User, name: string, email: string) {
  const token = newToken();
  const now = Date.now();
  await tx(async () => {
    await run("UPDATE invites SET cancelled_at = ? WHERE developer_id = ? AND email = ? AND accepted_at IS NULL AND cancelled_at IS NULL", now, dev.id, email);
    await run(
      "INSERT INTO invites (token_hash, developer_id, email, name, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
      hashToken(token), dev.id, email, name, now, now + INVITE_TTL_MS,
    );
  });
  // The contact email only once its inbox has confirmed it (Account → Invoice details); never the sign-in email.
  const from = (await get<{ n: string; e: string | null }>("SELECT COALESCE(business_name, name) AS n, contact_email AS e FROM users WHERE id = ?", dev.id))!;
  const url = `${await appUrl()}/invite/${token}`;
  await sendEmail({
    ...renderEmail({
      to: email,
      subject: `${from.n} invited you to JustShipItAnon`,
      heading: `${from.n} invited you`,
      paragraphs: [
        `Hi ${name.split(" ")[0]},`,
        `${from.n}${from.e ? ` (${from.e})` : ""} uses JustShipItAnon to run projects with clients. Accept to follow your projects with them: milestones, work to review, messages and invoices, in one place.`,
        "The link works for 7 days. If you weren't expecting this, ignore it and nothing happens.",
      ],
      cta: { label: "Accept the invite", url },
    }),
    secret: url,
  });
}

const Invite = z.object({
  name: z.string().trim().min(1, "Enter their name.").max(120, "Name is too long (120 characters at most)."),
  email: z.string().trim().max(200, "That email is too long.").email("That email doesn't look right."),
});

/** From Studio → Clients. The reply never says whether the address already has an account. */
export async function inviteClient(_: FormState, formData: FormData): Promise<FormState> {
  const dev = await requireUser("studio");
  const fields = { name: String(formData.get("name") ?? "").slice(0, 120), email: String(formData.get("email") ?? "").slice(0, 200) };
  const parsed = Invite.safeParse({ name: formData.get("name") ?? "", email: formData.get("email") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const { name, email } = parsed.data;
  if (email.toLowerCase() === dev.email.toLowerCase()) return { error: "That's your own email: you can't invite yourself.", fields };
  // Only says what the developer already knows: who is on their own client list.
  if (await get("SELECT 1 AS ok FROM developer_clients dc JOIN users u ON u.id = dc.client_id WHERE dc.developer_id = ? AND u.email = ?", dev.id, email)) {
    return { error: `${email} is already one of your clients.`, fields };
  }
  const wait = await consume([
    [`invite:dev:${dev.id}`, INVITES_PER_DEVELOPER],
    [`invite:addr:${dev.id}:${email.toLowerCase()}`, INVITES_PER_ADDRESS],
  ]);
  if (wait) return { error: waitMessage(wait), fields };
  await sendInvite(dev, name, email);
  revalidatePath("/studio/clients");
  return { ok: true, message: `Invite sent to ${email}.` };
}

/** A new link for an invite still waiting (the old link stops working). */
export async function resendInvite(_: FormState, formData: FormData): Promise<FormState> {
  const dev = await requireUser("studio");
  const email = String(formData.get("email") ?? "").trim();
  const invite = await get<{ name: string; email: string }>(
    "SELECT name, email FROM invites WHERE developer_id = ? AND email = ? AND accepted_at IS NULL AND cancelled_at IS NULL ORDER BY created_at DESC LIMIT 1",
    dev.id, email,
  );
  if (!invite) return { error: "That invite isn't waiting any more." };
  const wait = await consume([
    [`invite:dev:${dev.id}`, INVITES_PER_DEVELOPER],
    [`invite:addr:${dev.id}:${invite.email.toLowerCase()}`, INVITES_PER_ADDRESS],
  ]);
  if (wait) return { error: waitMessage(wait) };
  await sendInvite(dev, invite.name, invite.email);
  revalidatePath("/studio/clients");
  return { ok: true, message: `Sent a new link to ${invite.email}.` };
}

/** Withdraws a waiting invite. An accepted one is a client link and isn't touched. */
export async function cancelInvite(formData: FormData) {
  const dev = await requireUser("studio");
  await run(
    "UPDATE invites SET cancelled_at = ? WHERE developer_id = ? AND email = ? AND accepted_at IS NULL AND cancelled_at IS NULL",
    Date.now(), dev.id, String(formData.get("email") ?? "").trim(),
  );
  revalidatePath("/studio/clients");
}

const NewAccount = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(120, "Name is too long (120 characters at most).")
    .transform(plainName)
    .refine((v) => v.length > 0 && !mentionsPlatform(v), PLATFORM_NAME_ERROR),
  password: z
    .string()
    .min(8, "Choose a password of at least 8 characters.")
    .max(MAX_PASSWORD_LENGTH, `That password is too long (${MAX_PASSWORD_LENGTH} characters at most).`),
});

/** Marks the invite used; true only for the one request that did. */
async function claim(invite: OpenInvite) {
  const { changes } = await run(
    "UPDATE invites SET accepted_at = ? WHERE token_hash = ? AND accepted_at IS NULL AND cancelled_at IS NULL AND expires_at > ?",
    Date.now(), invite.token_hash, Date.now(),
  );
  return changes > 0;
}

const link = (developerId: number, clientId: number) =>
  run("INSERT INTO developer_clients (developer_id, client_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", developerId, clientId, Date.now());

/**
 * The invite page's button. Signed in as the invited address: links that account. Not signed in and
 * the address has no account yet: creates one (the link came to that inbox, so it counts as confirmed).
 * Anything else changes nothing: an invite never links an account other than the one it was sent to.
 */
export async function acceptInvite(_: FormState, formData: FormData): Promise<FormState> {
  const invite = await openInvite(String(formData.get("token") ?? ""));
  if (!invite) return { error: DEAD_INVITE };
  const me = await getUser();

  if (me) {
    if (me.email.toLowerCase() !== invite.email.toLowerCase()) return { error: "This invite is for another email address." };
    if (me.id === invite.developer_id) return { error: "You can't accept your own invite." };
    if (!(await claim(invite))) return { error: DEAD_INVITE };
    await link(invite.developer_id, me.id);
    // The invite reached this inbox, so the address is confirmed too.
    await run("UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?", Date.now(), me.id);
    redirect("/portal");
  }

  if (await get("SELECT 1 AS ok FROM users WHERE email = ?", invite.email)) return { error: "This email already has an account. Sign in first, then accept." };
  const fields = { name: String(formData.get("name") ?? "").slice(0, 120) };
  const parsed = NewAccount.safeParse({ name: formData.get("name") ?? "", password: formData.get("password") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  if (formData.get("terms") !== "on") return { error: "Tick the box to accept the terms and the privacy notice.", fields };
  const passwordHash = await hashPassword(parsed.data.password);

  const now = Date.now();
  const userId = await tx(async () => {
    if (!(await claim(invite))) return null;
    const { changes, id } = await run(
      `INSERT INTO users (email, name, password_hash, role, created_at, is_developer, email_verified_at, terms_accepted_at)
       VALUES (?, ?, ?, 'client', ?, 0, ?, ?) ON CONFLICT (email) DO NOTHING`,
      invite.email, parsed.data.name, passwordHash, now, now, now,
    );
    if (!changes) throw new Error("taken");
    await link(invite.developer_id, id);
    return id;
  }).catch((e) => {
    if (e instanceof Error && e.message === "taken") return null;
    throw e;
  });
  if (!userId) return { error: DEAD_INVITE };
  await dropPendingSignups(invite.email);
  await createSession(userId);
  await trustThisDevice(userId);
  redirect("/portal");
}
