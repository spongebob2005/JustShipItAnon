"use client";

import { useActionState } from "react";
import { saveBrief } from "@/app/actions/requests";
import { FormNote, Submit } from "@/components/forms";
import { LAST_DAY } from "@/lib/dates";

export type BriefFields = { name: string; details: string; budget: string; due_date: string };

/** What the client needs. `start` fills the form in when they reuse an earlier brief; `from` is the first day they can pick. */
export function BriefForm({ handle, developer, currency, from, start }: { handle: string; developer: string; currency: string; from: string; start?: BriefFields }) {
  const [state, action] = useActionState(saveBrief, undefined);
  const v = (k: keyof BriefFields) => state?.fields?.[k] ?? start?.[k] ?? "";
  return (
    // Re-keyed on each reply so the typed text comes back after an error.
    <form key={JSON.stringify(state?.fields ?? {})} action={action} className="grid gap-4">
      <input type="hidden" name="handle" value={handle} />
      <label className="field">
        <span className="label">Project name</span>
        <input name="name" required minLength={2} maxLength={160} defaultValue={v("name")} placeholder="Booking site for my salon" className="input" />
      </label>
      <label className="field">
        <span className="label">What do you need?</span>
        <textarea name="details" required minLength={20} maxLength={4000} rows={8} defaultValue={v("details")} placeholder="What it should do, who it's for, and anything you already have." className="input" />
      </label>
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
        <label className="field">
          <span className="label">Budget in {currency} (optional)</span>
          <input name="budget" inputMode="numeric" maxLength={16} defaultValue={v("budget")} placeholder="2000" className="input" />
        </label>
        <label className="field">
          <span className="label">Needed by (optional)</span>
          <input name="due_date" type="date" min={from} max={LAST_DAY} defaultValue={v("due_date")} className="input" />
        </label>
      </div>
      <p className="text-sm text-ink-2">{developer} will see your name, email and this brief. Nothing is sent until you confirm on the next page.</p>
      <FormNote state={state} />
      <div><Submit className="btn btn-signal w-full py-3 text-base sm:w-auto" pendingText="Saving…">Continue</Submit></div>
    </form>
  );
}
