"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/types";

export function Submit({ children, className = "btn btn-signal", pendingText = "Working…", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} {...rest}>
      {pending ? pendingText : children}
    </button>
  );
}

export function FormNote({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="border-2 border-bad bg-bad/5 px-3 py-2 text-sm text-bad">{state.error}</p>;
  if (state.message && !state.secret) return <p role="status" className="border-2 border-good bg-good/5 px-3 py-2 text-sm text-good">{state.message}</p>;
  return null;
}

/** Shows a generated password exactly once, with a copy button. */
export function SecretReveal({ state, label = "Temporary password" }: { state: FormState; label?: string }) {
  const [copied, setCopied] = useState(false);
  if (!state?.secret) return null;
  return (
    <div className="border-2 border-ink bg-paper-2 p-3 text-sm">
      <p className="font-semibold">{state.message}</p>
      <p className="label mt-2">{label} (shown once; send it to them privately. They&apos;ll choose their own at first login)</p>
      <div className="mt-1 flex items-center gap-2">
        <code className="flex-1 border-2 border-ink bg-card px-2 py-1 font-mono">{state.secret}</code>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            navigator.clipboard.writeText(state.secret!);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

type StateAction = (state: FormState, formData: FormData) => Promise<FormState>;

/** Small form wrapper for actions that return a FormState (errors + one-time secrets). */
export function StatefulForm({
  action,
  children,
  className = "grid gap-3",
  submit,
  hidden,
}: {
  action: StateAction;
  children?: React.ReactNode;
  className?: string;
  submit: React.ReactNode;
  hidden?: Record<string, string | number>;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <FormNote state={state} />
      <SecretReveal state={state} />
      <div>{submit}</div>
    </form>
  );
}

export function ConfirmButton({ children, message, className = "btn btn-sm btn-ghost" }: { children: React.ReactNode; message: string; className?: string }) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
