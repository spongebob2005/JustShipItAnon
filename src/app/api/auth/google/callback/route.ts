import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createSession, getUser, homeFor, trustThisDevice } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { get, run, tx } from "@/lib/db";
import { queueEmails, renderEmail } from "@/lib/email";
import { decodeFlow, finishGoogleFlow, GOOGLE_COOKIE, GOOGLE_COOKIE_PATH, googleEnabled, GoogleSignInError } from "@/lib/google";
import { NO_PASSWORD } from "@/lib/password";
import { safeRedirectPath } from "@/lib/security";
type Account = { id: number; is_developer: number; google_sub: string | null; must_change_password: number; two_step: number };

/**
 * Back from Google. Signs in only to an account the studio already created:
 * the one linked to this Google account, or else the one with this verified email (which links it).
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
    redirect(request.nextUrl.searchParams.get("error") === "access_denied" ? "/login" : "/login?error=google_failed");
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

  if (!identity.emailVerified) redirect("/login?error=google_unverified");

  const cols = "id, is_developer, google_sub, must_change_password, (totp_secret IS NOT NULL) AS two_step";
  const user =
    (await get<Account>(`SELECT ${cols} FROM users WHERE google_sub = ?`, identity.sub)) ??
    (await get<Account>(`SELECT ${cols} FROM users WHERE email = ?`, identity.email));
  // An account with two-step sign-in on signs in with its password and code only: Google would skip
  // the code. Same answer as an unknown account, so this doesn't reveal which accounts use two-step.
  if (!user || user.two_step) redirect("/login?error=google_no_account");
  // The email matches, but this account is already tied to a different Google account.
  if (user.google_sub && user.google_sub !== identity.sub) redirect("/login?error=google_mismatch");

  await tx(async () => {
    await run("UPDATE users SET google_sub = ?, google_email = ? WHERE id = ?", identity.sub, identity.email, user.id);
    // Still on a temporary password the studio sent: Google has proven who they are, so retire it
    // (it may sit in an email somewhere). They can set their own password later from Account.
    if (user.must_change_password) await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", NO_PASSWORD, user.id);
  });

  await createSession(user.id);
  await trustThisDevice(user.id);
  redirect(safeRedirectPath(flow?.next, homeFor(user)));
}
