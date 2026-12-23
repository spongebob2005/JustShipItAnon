"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signUp } from "@/app/actions/signup";
import { FormNote, Submit } from "@/components/forms";

/** `request`: the brief waiting in this browser is sent once they confirm their address. */
export function SignUpForm({ kind, request = false }: { kind: "developer" | "client"; request?: boolean }) {
  const [state, action] = useActionState(signUp, undefined);
  if (state?.ok) {
    return (
      <p role="status" className="border-2 border-good bg-card px-4 py-3 text-sm">
        <span className="font-semibold text-good">Almost there.</span> {state.message}
        {request && " Your request is sent as soon as you confirm."}
      </p>
    );
  }
  return (
    // Re-keyed on each reply so the typed name and email come back after an error.
    <form key={JSON.stringify(state?.fields ?? {})} action={action} className="grid gap-4">
      <input type="hidden" name="kind" value={kind} />
      {request && <input type="hidden" name="request" value="1" />}
      <label className="field">
        <span className="label">Your name</span>
        <input name="name" required maxLength={120} autoComplete="name" className="input" defaultValue={state?.fields?.name} />
      </label>
      <label className="field">
        <span className="label">Email</span>
        <input name="email" type="email" required maxLength={200} autoComplete="email" className="input" defaultValue={state?.fields?.email} />
      </label>
      <label className="field">
        <span className="label">Password (8 characters or more)</span>
        <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input name="terms" type="checkbox" required className="mt-1 size-4 shrink-0 accent-[var(--signal)]" />
        <span>
          I agree to the <Link href="/terms" target="_blank" className="font-semibold underline underline-offset-2">terms</Link> and
          the <Link href="/privacy" target="_blank" className="font-semibold underline underline-offset-2">privacy notice</Link>.
        </span>
      </label>
      <FormNote state={state} />
      <Submit className="btn btn-signal w-full py-3 text-base" pendingText="Creating…">Create account</Submit>
    </form>
  );
}
