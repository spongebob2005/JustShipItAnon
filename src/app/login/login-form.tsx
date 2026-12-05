"use client";

import { useActionState } from "react";
import { login } from "@/app/actions/auth";
import { FormNote, Submit } from "@/components/forms";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(login, undefined);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="field">
        <span className="label">Email</span>
        <input key={state?.fields?.email} name="email" type="email" required autoComplete="email" className="input" defaultValue={state?.fields?.email} />
      </label>
      <label className="field">
        <span className="label">Password</span>
        <input name="password" type="password" required autoComplete="current-password" className="input" />
      </label>
      <FormNote state={state} />
      <Submit className="btn btn-signal w-full py-3 text-base" pendingText="Signing in…">Sign in</Submit>
    </form>
  );
}
