"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login } from "@/app/actions/auth";
import { FormNote, Submit } from "@/components/forms";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(login, undefined);

  // Password accepted; this account also needs the code from its authenticator app.
  if (state?.step === "code") {
    return (
      <form action={action} className="grid gap-4">
        <input type="hidden" name="next" value={next} />
        <p className="text-sm text-ink-2">Open your authenticator app and enter the 6-digit code for JustShipItAnon.</p>
        <label className="field">
          <span className="label">Code</span>
          <input
            name="code"
            required
            autoFocus
            inputMode="numeric"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            autoComplete="one-time-code"
            className="input font-mono text-lg tracking-[0.3em]"
          />
        </label>
        <FormNote state={state} />
        <Submit className="btn btn-signal w-full py-3 text-base" pendingText="Checking…">Verify</Submit>
      </form>
    );
  }

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="field">
        <span className="label">Email</span>
        <input key={state?.fields?.email} name="email" type="email" required autoComplete="email" className="input" defaultValue={state?.fields?.email} />
      </label>
      <label className="field">
        <span className="flex items-baseline justify-between gap-3">
          <span className="label">Password</span>
          <Link href="/forgot" className="text-xs font-semibold underline underline-offset-2 hover:text-signal-text">Forgot password?</Link>
        </span>
        <input name="password" type="password" required autoComplete="current-password" className="input" />
      </label>
      <FormNote state={state} />
      <Submit className="btn btn-signal w-full py-3 text-base" pendingText="Signing in…">Sign in</Submit>
    </form>
  );
}
