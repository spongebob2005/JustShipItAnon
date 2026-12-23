"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { mentionsPlatform, PLATFORM_NAME_ERROR, plainName } from "@/lib/names";
import { getUser, homeFor, requireUser } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { get, run, tx } from "@/lib/db";
import { sendSignupLink, sendVerifyLink, VERIFY_TTL_MS } from "@/lib/account-email";
import { renderEmail, sendEmail } from "@/lib/email";
import { hashPassword, MAX_PASSWORD_LENGTH, PasswordChecksBusy, verifyPassword } from "@/lib/password";
import { clientIp, consume, type Limit, waitMessage } from "@/lib/rate-limit";
import { createPendingSignup, dropPendingSignups, peekPendingSignup, takePendingSignup } from "@/lib/pending-signup";
import { currentDraft, draftByHash, keepDraft, sendRequest } from "@/lib/requests";
import { consumeToken } from "@/lib/tokens";
import type { FormState } from "@/lib/types";

const HOUR = 60 * 60_000;
// New accounts from one IP: plenty for a shared office, too few to farm accounts.
const SIGNUPS_PER_IP: Limit = { limit: 5, windowMs: HOUR };
// Each attempt emails the address, so this caps what a stranger can send to someone else's inbox.
const SIGNUPS_PER_EMAIL: Limit = { limit: 3, windowMs: HOUR };
// Behind no known proxy every visitor shares one counter, so it's looser.
const SIGNUPS_IF_NO_IP: Limit = { limit: 50, windowMs: HOUR };
const RESENDS_PER_USER: Limit = { limit: 3, windowMs: HOUR };
// Password tries on one sign-up's confirmation link.
const CONFIRM_TRIES: Limit = { limit: 8, windowMs: HOUR };

/** The same reply whether or not the email already has an account, so the form can't be used to look accounts up. */
const CHECK_INBOX = "Check your inbox for a link to confirm your email address. It works for 24 hours.";

const SignUp = z.object({
  name: z.string().trim().min(1, "Tell us your name.").max(120, "Name is too long (120 characters at most).")
    .transform(plainName)
    .refine((v) => v.length > 0 && !mentionsPlatform(v), PLATFORM_NAME_ERROR),
  email: z.string().trim().max(200, "That email is too long.").email("That email doesn't look right."),
  password: z
    .string()
    .min(8, "Choose a password of at least 8 characters.")
    .max(MAX_PASSWORD_LENGTH, `That password is too long (${MAX_PASSWORD_LENGTH} characters at most).`),
});

/**
 * Someone creates their own account: a client with kind=client, otherwise a developer. With request=1
 * the brief waiting in this browser is sent as soon as they confirm their address.
 */
export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const fields = { name: String(formData.get("name") ?? "").slice(0, 120), email: String(formData.get("email") ?? "").slice(0, 200) };
  const parsed = SignUp.safeParse({ name: formData.get("name") ?? "", email: formData.get("email") ?? "", password: formData.get("password") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  if (formData.get("terms") !== "on") return { error: "Tick the box to accept the terms and the privacy notice.", fields };
  const { name, email, password } = parsed.data;

  const ip = await clientIp();
  const wait = await consume([
    [`signup:email:${email.toLowerCase()}`, SIGNUPS_PER_EMAIL],
    ip ? [`signup:ip:${ip}`, SIGNUPS_PER_IP] : ["signup:all", SIGNUPS_IF_NO_IP],
  ]);
  if (wait) return { error: waitMessage(wait), fields };

  // Hashed whether or not the address is taken, so the reply takes the same time either way.
  const passwordHash = await hashPassword(password);
  const existing = await get<{ id: number; email: string; name: string; email_verified_at: number | null }>(
    "SELECT id, email, name, email_verified_at FROM users WHERE email = ?",
    email,
  );
  if (!existing) {
    // No account yet: it's created only when this sign-up's link is used (see confirmEmail).
    const client = formData.get("kind") === "client";
    const draft = client && formData.get("request") === "1" ? await currentDraft() : null;
    if (draft) await keepDraft(draft.token_hash);
    const token = await createPendingSignup(
      { email, name, password_hash: passwordHash, terms_accepted_at: Date.now(), is_developer: client ? 0 : 1, draft_hash: draft?.token_hash ?? null },
      VERIFY_TTL_MS,
    );
    await sendSignupLink(email, token);
    return { ok: true, message: CHECK_INBOX };
  }

  // Taken. Nothing about that account changes; its owner gets a note (or a new link, if they never confirmed).
  if (!existing.email_verified_at) await sendVerifyLink(existing);
  else {
    await sendEmail({
      ...renderEmail({
        to: existing.email,
        subject: "You already have a JustShipItAnon account",
        heading: "You already have an account",
        paragraphs: [
          `Hi ${existing.name.split(" ")[0]},`,
          "Someone, maybe you, tried to create a new JustShipItAnon account with this email address. It already has one, so nothing was changed.",
          "Sign in with your password, or choose a new one with \"Forgot password\" on the sign-in page. If this wasn't you, you can ignore this email.",
        ],
        cta: { label: "Sign in", url: `${await appUrl()}/login` },
      }),
      evenIfSuspended: true,
    });
  }
  return { ok: true, message: CHECK_INBOX };
}

/** The button on the page a confirmation link opens. */
export async function confirmEmail(_: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const pending = await peekPendingSignup(token);
  if (pending) {
    // Ties the link to whoever started that sign-up: someone who signed up first with your address
    // can't have you confirm their account (and their password) by clicking their email.
    const wait = await consume([[`confirm:${token.slice(0, 16)}`, CONFIRM_TRIES]]);
    if (wait) return { error: waitMessage(wait) };
    const password = String(formData.get("password") ?? "").slice(0, MAX_PASSWORD_LENGTH);
    let matches = false;
    try {
      matches = password !== "" && (await verifyPassword(password, pending.password_hash));
    } catch (e) {
      if (e instanceof PasswordChecksBusy) return { error: "The server is busy. Try again in a few seconds." };
      throw e;
    }
    if (!matches) return { error: "That isn't the password chosen for this sign-up. If you didn't sign up with this link, ignore it." };
  }
  const signup = pending && (await takePendingSignup(token));
  if (signup) {
    const now = Date.now();
    const id = await tx(async () => {
      const made = await run(
        `INSERT INTO users (email, name, password_hash, role, created_at, is_developer, developer_since, email_verified_at, terms_accepted_at)
         VALUES (?, ?, ?, 'client', ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING`,
        signup.email, signup.name, signup.password_hash, now, signup.is_developer ? 1 : 0, signup.is_developer ? now : null, now, signup.terms_accepted_at,
      );
      if (!made.changes) return null;
      // The brief is theirs now, so it's there when they sign in, whichever device they use.
      if (signup.draft_hash) await run("UPDATE request_drafts SET user_id = ? WHERE token_hash = ? AND user_id IS NULL", made.id, signup.draft_hash);
      return made.id;
    });
    await dropPendingSignups(signup.email);
    if (!id) return { error: "That email already has an account. Sign in, or use Forgot password." };
    let request = "";
    if (signup.draft_hash) {
      const draft = await draftByHash(signup.draft_hash);
      // The account stands whatever happens to the request.
      const sent = draft && (await sendRequest({ id }, draft).catch((e) => void console.error("[requests] send after sign-up failed:", e)));
      // Nothing to mention when they discarded the brief meanwhile.
      if (draft) request = sent && "id" in sent ? "&request=sent" : "&request=kept";
    }
    redirect(`/login?confirmed=1${request}`);
  }

  // A link sent to an existing account that hasn't confirmed its address yet.
  const userId = await consumeToken(token, "verify");
  if (!userId) return { error: "This link has expired or was already used. Sign up again, or sign in to get a new one." };
  await run("UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?", Date.now(), userId);
  const me = await getUser();
  if (me?.id === userId) redirect(homeFor(me));
  redirect("/login?confirmed=1");
}

/** From /verify: a new confirmation link for the signed-in account. */
export async function resendVerification(): Promise<FormState> {
  const user = await requireUser(undefined, { allowUnverified: true });
  if (user.email_verified) redirect(homeFor(user));
  const wait = await consume([[`verify:resend:${user.id}`, RESENDS_PER_USER]]);
  if (wait) return { error: waitMessage(wait) };
  await sendVerifyLink(user);
  return { ok: true, message: `Sent a new link to ${user.email}.` };
}

/** Account → Developer side: a client account starts running its own projects too. */
export async function becomeDeveloper(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.is_developer) redirect("/studio");
  if (formData.get("terms") !== "on") return { error: "Tick the box to agree to the terms first." };
  // A developer's name goes on invoices and emails; one set before the name rule must pass it now.
  if (mentionsPlatform(user.name)) return { error: `${PLATFORM_NAME_ERROR} Change your name under Profile first.` };
  await run("UPDATE users SET is_developer = 1, developer_since = ?, terms_accepted_at = ? WHERE id = ? AND is_developer = 0", Date.now(), Date.now(), user.id);
  redirect("/studio");
}
