import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { confirmEmail, resendVerification } from "@/app/actions/signup";
import { AuthFrame } from "@/components/auth-frame";
import { StatefulForm, Submit } from "@/components/forms";
import { getUser, homeFor } from "@/lib/auth";
import { pendingSignupIsLive } from "@/lib/pending-signup";
import { tokenIsLive } from "@/lib/tokens";

export const metadata: Metadata = { title: "Confirm your email" };

/**
 * Two jobs: the page a confirmation link opens (a button confirms, so a mail scanner opening the
 * link doesn't use it up), and where a signed-in account waits until its address is confirmed.
 */
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = Array.isArray(raw) ? raw[0] : raw;

  if (token) {
    if (!(await pendingSignupIsLive(token)) && !(await tokenIsLive(token, "verify"))) {
      return (
        <AuthFrame title="Link expired" intro="This link has expired or was already used.">
          <p className="mt-6 text-sm text-ink-2">
            If you&apos;ve confirmed already, just <Link href="/login" className="font-semibold underline underline-offset-2">sign in</Link>.
            Otherwise sign up again for a new link.
          </p>
        </AuthFrame>
      );
    }
    return (
      <AuthFrame title="Confirm your email" intro="One click and your account is ready. Then sign in with the password you chose.">
        <StatefulForm action={confirmEmail} hidden={{ token }} className="mt-8 grid gap-3" submit={<Submit className="btn btn-signal w-full py-3 text-base" pendingText="Confirming…">Confirm my email</Submit>} />
      </AuthFrame>
    );
  }

  const user = await getUser();
  if (!user) redirect("/login");
  if (user.email_verified) redirect(homeFor(user));
  return (
    <AuthFrame title="Check your inbox" intro={<>We sent a link to <span className="font-semibold">{user.email}</span>. Open it to confirm your address.</>}>
      <StatefulForm action={resendVerification} className="mt-8 grid gap-3" submit={<Submit className="btn w-full" pendingText="Sending…">Send a new link</Submit>} />
      <form action={logout} className="mt-6 border-t-2 border-line pt-5 text-sm text-ink-2">
        Wrong address? <button className="font-semibold underline underline-offset-2 hover:text-signal">Sign out</button> and create the
        account again with the right one.
      </form>
    </AuthFrame>
  );
}
