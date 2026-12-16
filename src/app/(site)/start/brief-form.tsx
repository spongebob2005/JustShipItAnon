"use client";

import Link from "next/link";
import { useActionState } from "react";
import { submitBrief } from "@/app/actions/leads";
import { FormNote, Submit } from "@/components/forms";

type Props = { projectTypes: string[]; budgets: string[]; timelines: string[] };

export function BriefForm({ projectTypes, budgets, timelines }: Props) {
  const [state, action] = useActionState(submitBrief, undefined);
  const f = state?.fields ?? {};
  // Re-key the form when an error comes back so inputs remount with the echoed values.
  const formKey = state?.error ? JSON.stringify(f).length + (state.error ?? "") : "fresh";

  if (state?.ok) {
    return (
      <div className="card p-8 text-center">
        <p className="label">Manifest received</p>
        <p className="display mt-3 text-4xl text-signal">{state.message}</p>
        <p className="mx-auto mt-4 max-w-md text-ink-2">
          Thanks. Your brief is in the queue. We&apos;ll reply within one business day with questions or a time to talk.
        </p>
        <Link href="/" className="btn mt-8">Back to home</Link>
      </div>
    );
  }

  return (
    <form key={formKey} action={action} className="card grid gap-5 p-6 sm:p-8">
      {/* honeypot */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <div className="grid gap-5 grid-cols-1 sm:grid-cols-2">
        <label className="field">
          <span className="label">Your name *</span>
          <input name="name" required className="input" defaultValue={f.name} autoComplete="name" />
        </label>
        <label className="field">
          <span className="label">Email *</span>
          <input name="email" type="email" required className="input" defaultValue={f.email} autoComplete="email" />
        </label>
      </div>
      <label className="field">
        <span className="label">Company</span>
        <input name="company" className="input" defaultValue={f.company} autoComplete="organization" />
      </label>
      <fieldset className="field">
        <legend className="label mb-2">What are we shipping?</legend>
        <div className="flex flex-wrap gap-2">
          {projectTypes.map((t, i) => (
            <label key={t} className="cursor-pointer">
              <input type="radio" name="project_type" value={t} defaultChecked={f.project_type ? f.project_type === t : i === 0} className="peer sr-only" />
              <span className="inline-block border-2 border-ink px-3 py-1.5 text-sm font-semibold peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-signal">
                {t}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-5 grid-cols-1 sm:grid-cols-2">
        <label className="field">
          <span className="label">Budget</span>
          <select name="budget" className="input" defaultValue={f.budget ?? ""}>
            <option value="">Choose…</option>
            {budgets.map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Timeline</span>
          <select name="timeline" className="input" defaultValue={f.timeline ?? ""}>
            <option value="">Choose…</option>
            {timelines.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        <span className="label">The brief *</span>
        <textarea
          name="details"
          required
          minLength={20}
          defaultValue={f.details}
          rows={6}
          className="input"
          placeholder="What are you building, who is it for, and what does done look like?"
        />
      </label>
      <FormNote state={state} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-muted">We only use these details to reply to you.</p>
        <Submit pendingText="Sending…">Send brief →</Submit>
      </div>
    </form>
  );
}
