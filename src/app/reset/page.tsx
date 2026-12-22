import type { Metadata } from "next";
import Link from "next/link";
import { resetPassword } from "@/app/actions/reset";
import { AuthFrame } from "@/components/auth-frame";
import { StatefulForm, Submit } from "@/components/forms";
import { tokenIsLive } from "@/lib/tokens";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  if (!(await tokenIsLive(token, "reset"))) {
    return (
      <AuthFrame title="Link expired" intro="This link has expired or was already used.">
        <p className="mt-6 text-sm text-ink-2">
          <Link href="/forgot" className="font-semibold underline underline-offset-2 hover:text-signal-text">Ask for a new link</Link>. Each one
          works once, for an hour.
        </p>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Choose a new password" intro="This signs your account out on every other device.">
      <StatefulForm
        action={resetPassword}
        hidden={{ token }}
        className="mt-8 grid gap-4"
        submit={<Submit className="btn btn-signal w-full py-3 text-base" pendingText="Saving…">Save the new password</Submit>}
      >
        <label className="field">
          <span className="label">New password (8 characters or more)</span>
          <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
        </label>
        <label className="field">
          <span className="label">Type it again</span>
          <input name="confirm" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
        </label>
      </StatefulForm>
    </AuthFrame>
  );
}
