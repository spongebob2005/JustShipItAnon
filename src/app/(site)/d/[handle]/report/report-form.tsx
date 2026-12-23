"use client";

import { useActionState } from "react";
import { reportPage } from "@/app/actions/reports";
import { FormNote, Submit } from "@/components/forms";

export function ReportForm({ handle, reasons, email }: { handle: string; reasons: Record<string, string>; email: string }) {
  const [state, action] = useActionState(reportPage, undefined);
  if (state?.ok) return <FormNote state={state} />;
  const v = state?.fields;
  return (
    // Re-keyed on each reply so what was typed comes back after an error.
    <form key={JSON.stringify(v ?? {})} action={action} className="grid gap-4">
      <input type="hidden" name="handle" value={handle} />
      <label className="field">
        <span className="label">What&apos;s wrong?</span>
        <select name="reason" required defaultValue={v?.reason ?? ""} className="input">
          <option value="" disabled>Pick one</option>
          {Object.entries(reasons).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="label">Details</span>
        <textarea name="details" required minLength={10} maxLength={2000} rows={6} defaultValue={v?.details} placeholder="What happened, and links to anything that shows it." className="input" />
      </label>
      <label className="field">
        <span className="label">Your email</span>
        <input name="email" type="email" required maxLength={200} autoComplete="email" defaultValue={v?.email ?? email} className="input" />
      </label>
      <p className="text-sm text-ink-2">We may write to you if we need to know more.</p>
      <FormNote state={state} />
      <div><Submit className="btn btn-signal w-full py-3 text-base sm:w-auto" pendingText="Sending…">Send report</Submit></div>
    </form>
  );
}
