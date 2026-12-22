import type { Metadata } from "next";
import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { acceptInvite } from "@/app/actions/invites";
import { AuthFrame } from "@/components/auth-frame";
import { StatefulForm, Submit } from "@/components/forms";
import { getUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { openInvite } from "@/lib/invites";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await openInvite(token);
  if (!invite) {
    return (
      <AuthFrame title="Invite not valid" intro="This invite has expired, was cancelled or was already used.">
        <p className="mt-6 text-sm text-ink-2">
          Ask your developer to send a new one. Already accepted it?{" "}
          <Link href="/login" className="font-semibold underline underline-offset-2 hover:text-signal-text">Sign in</Link>.
        </p>
      </AuthFrame>
    );
  }
  const from = invite.developer_email ? `${invite.developer_name} (${invite.developer_email})` : invite.developer_name;
  const accept = (label: string) => <Submit className="btn btn-signal w-full py-3 text-base" pendingText="Accepting…">{label}</Submit>;
  const me = await getUser();

  if (me) {
    if (me.email.toLowerCase() !== invite.email.toLowerCase()) {
      return (
        <AuthFrame title="This invite is for another email" intro={<>It was sent to {invite.email}, and you&apos;re signed in as {me.email}.</>}>
          <form action={logout} className="mt-8">
            <button className="btn w-full">Sign out, then open the link again</button>
          </form>
        </AuthFrame>
      );
    }
    return (
      <AuthFrame title={`Work with ${invite.developer_name}?`} intro={<>{from} invited you to follow your projects with them here.</>}>
        <StatefulForm action={acceptInvite} hidden={{ token }} className="mt-8 grid gap-3" submit={accept("Accept")} />
      </AuthFrame>
    );
  }

  if (await get("SELECT 1 AS ok FROM users WHERE email = ?", invite.email)) {
    return (
      <AuthFrame title={`Work with ${invite.developer_name}?`} intro={<>{from} invited {invite.email}. That email already has an account: sign in to accept.</>}>
        <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="btn btn-signal mt-8 w-full py-3 text-base">
          Sign in to accept
        </Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title={`Join ${invite.developer_name} on JustShipItAnon`} intro={<>{from} invited {invite.email}. Choose a password to follow your projects.</>}>
      <StatefulForm action={acceptInvite} hidden={{ token }} className="mt-8 grid gap-4" submit={accept("Create my account")}>
        <label className="field">
          <span className="label">Your name</span>
          <input name="name" required maxLength={120} autoComplete="name" className="input" defaultValue={invite.name} />
        </label>
        <label className="field">
          <span className="label">Password (8 characters or more)</span>
          <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input name="terms" type="checkbox" required className="mt-1 size-4 shrink-0 accent-[var(--signal)]" />
          <span>
            I agree to the <Link href="/terms" target="_blank" className="font-semibold underline underline-offset-2">terms</Link> and the{" "}
            <Link href="/privacy" target="_blank" className="font-semibold underline underline-offset-2">privacy notice</Link>.
          </span>
        </label>
      </StatefulForm>
    </AuthFrame>
  );
}
