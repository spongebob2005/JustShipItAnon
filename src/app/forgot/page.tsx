import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/reset";
import { AuthFrame } from "@/components/auth-frame";
import { StatefulForm, Submit } from "@/components/forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <AuthFrame title="Forgot password" intro="Enter your email and we'll send a link to choose a new password.">
      <StatefulForm
        action={requestPasswordReset}
        className="mt-8 grid gap-4"
        submit={<Submit className="btn btn-signal w-full py-3 text-base" pendingText="Sending…">Send the link</Submit>}
      >
        <label className="field">
          <span className="label">Email</span>
          <input name="email" type="email" required maxLength={200} autoComplete="email" className="input" />
        </label>
      </StatefulForm>
      <p className="mt-10 border-t-2 border-line pt-5 text-sm text-ink-2">
        Remembered it? <Link href="/login" className="font-semibold underline underline-offset-2 hover:text-signal-text">Sign in</Link>.
      </p>
    </AuthFrame>
  );
}
