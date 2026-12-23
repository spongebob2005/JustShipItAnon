import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createSession, getUser, trustThisDevice } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { get, run, tx } from "@/lib/db";
import { queueEmails, renderEmail } from "@/lib/email";
import { decodeFlow, finishGoogleFlow, GOOGLE_COOKIE, GOOGLE_COOKIE_PATH, googleEnabled, type GoogleFlow, GoogleSignInError, signupPage } from "@/lib/google";
import { mentionsPlatform, plainName } from "@/lib/names";
import { NO_PASSWORD } from "@/lib/password";
import { dropPendingSignups } from "@/lib/pending-signup";
import { clientIp, consume, type Limit } from "@/lib/rate-limit";
import { landingFor } from "@/lib/requests";
import { safeRedirectPath } from "@/lib/security";
type Account = { id: number; is_developer: number; google_sub: string | null; must_change_password: number; two_step: number };

// Accounts made with Google, per IP (the same allowance as the sign-up form).
const GOOGLE_SIGNUPS_PER_IP: Limit = { limit: 5, windowMs: 60 * 60_000 };
const GOOGLE_SIGNUPS_IF_NO_IP: Limit = { limit: 50, windowMs: 60 * 60_000 };

/**
 * Back from Google. Signs in to the account linked to this Google account, or else the one with this
 * verified email (which links it). From a sign-up page, an email with no account gets a new one (Google
 * has confirmed the address), and a client account on the developer page is offered the developer side.
 */
export async function GET(request: NextRequest) {
  if (!googleEnabled()) redirect("/login?error=google_off");
  const jar = await cookies();
  const flow = decodeFlow(jar.get(GOOGLE_COOKIE)?.value);
  jar.delete({ name: GOOGLE_COOKIE, path: GOOGLE_COOKIE_PATH });

  let identity;
  try {
    identity = await finishGoogleFlow(request.nextUrl.searchParams, flow, `${await appUrl()}/api/auth/google/callback`);
  } catch (e) {
    if (!(e instanceof GoogleSignInError)) console.error("[google] sign-in failed:", e);
    else console.warn("[google] sign-in rejected:", e.message);
    if (flow?.link) redirect("/account?google=failed");
    const back = flow?.signup ? signupPage(flow) : "/login";
    redirect(request.nextUrl.searchParams.get("error") === "access_denied" ? back : `${back}?error=google_failed`);
  }

  if (flow?.link) {
    // Connecting Google to the account that's signed in now (any Google email; it's their choice).
    const me = await getUser();
    if (!me) redirect("/login?next=/account");
    if (me.two_step) redirect("/account?google=failed");
    const owner = await get<{ id: number }>("SELECT id FROM users WHERE google_sub = ?", identity.sub);
    if (owner && owner.id !== me.id) redirect("/account?google=taken");
    await run("UPDATE users SET google_sub = ?, google_email = ? WHERE id = ?", identity.sub, identity.email, me.id);
    // Tell the sign-in address, so a connection made by someone holding the session doesn't go unnoticed.
    queueEmails([
      renderEmail({
        to: me.email,
        subject: "Google sign-in was connected to your account",
        heading: "Google sign-in connected",
        paragraphs: [
          `Hi ${me.name.split(" ")[0]},`,
          `The Google account ${identity.email} can now sign in to your JustShipItAnon account.`,
          "If you didn't do this, choose a new password now: that signs out every other device and disconnects this Google account.",
        ],
        cta: { label: "Open Account", url: `${await appUrl()}/account` },
      }),
    ]);
    redirect("/account?google=linked");
  }

  const back = flow?.signup ? signupPage(flow) : "/login";
  if (!identity.emailVerified) redirect(`${back}?error=google_unverified`);

  const cols = "id, is_developer, google_sub, must_change_password, (totp_secret IS NOT NULL) AS two_step";
  const user =
    (await get<Account>(`SELECT ${cols} FROM users WHERE google_sub = ?`, identity.sub)) ??
    (await get<Account>(`SELECT ${cols} FROM users WHERE email = ?`, identity.email));
  // An account with two-step sign-in on signs in with its password and code only: Google would skip
  // the code. Same answer as an unknown account, so this doesn't reveal which accounts use two-step.
  if (!user && flow?.signup) await signUpWithGoogle(identity, flow);
  if (!user || user.two_step) redirect(`${back}?error=google_no_account`);
  // The email matches, but this account is already tied to a different Google account.
  if (user.google_sub && user.google_sub !== identity.sub) redirect(`${back}?error=google_mismatch`);

  await tx(async () => {
    await run("UPDATE users SET google_sub = ?, google_email = ? WHERE id = ?", identity.sub, identity.email, user.id);
    // Still on a temporary password the studio sent: Google has proven who they are, so retire it
    // (it may sit in an email somewhere). They can set their own password later from Account.
    if (user.must_change_password) await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", NO_PASSWORD, user.id);
  });

  await createSession(user.id);
  await trustThisDevice(user.id);
  // Came to sign up as a developer but is already someone's client: offer the developer side.
  if (flow?.signup && !flow.client && !user.is_developer) redirect("/account?developer=offer#developer");
  redirect(safeRedirectPath(flow?.next, "") || (await landingFor(user)));
}

/** A new account for a Google-confirmed address nobody uses yet; signs it in. Never returns. */
async function signUpWithGoogle(identity: { sub: string; email: string; name: string | null }, flow: GoogleFlow): Promise<never> {
  const ip = await clientIp();
  const wait = await consume([ip ? [`signup:ip:${ip}`, GOOGLE_SIGNUPS_PER_IP] : ["signup:all", GOOGLE_SIGNUPS_IF_NO_IP]]);
  if (wait) redirect(`${signupPage(flow)}?error=google_busy`);

  // Google's name, else the start of the address, else a plain word: none may pass for the site.
  const name =
    [identity.name ?? "", identity.email.split("@")[0]].map((n) => plainName(n).slice(0, 120)).find((n) => n && !mentionsPlatform(n)) ?? (flow.client ? "Client" : "Developer");
  const now = Date.now();
  // The sign-up page's terms box was ticked before leaving for Google (checked when the flow started).
  const { changes, id } = await run(
    `INSERT INTO users (email, name, password_hash, role, created_at, is_developer, developer_since, email_verified_at, terms_accepted_at, google_sub, google_email)
     VALUES (?, ?, ?, 'client', ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    identity.email, name, NO_PASSWORD, now, flow.client ? 0 : 1, flow.client ? null : now, now, now, identity.sub, identity.email,
  );
  // Someone made the account a moment ago (another tab, or the sign-up form's link): just sign in again.
  if (!changes) redirect("/login?error=google_failed");
  // A password sign-up for the same address is waiting for its link: Google has confirmed it, so that's done.
  await dropPendingSignups(identity.email);
  await createSession(id);
  await trustThisDevice(id);
  redirect(flow.client ? safeRedirectPath(flow.next, "/portal") : "/studio");
}
