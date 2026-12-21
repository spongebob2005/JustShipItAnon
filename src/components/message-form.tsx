"use client";

import { useActionState } from "react";
import { postMessage } from "@/app/actions/projects";
import { FormNote, Submit } from "./forms";

/** The reply box under a project's messages. Shows "too quickly" and similar notes in place and keeps the typed text. */
export function MessageForm({ projectId, placeholder }: { projectId: number; placeholder: string }) {
  const [state, action] = useActionState(postMessage, undefined);
  // React clears the form after every submit; re-keying on an error remounts the box with the echoed text.
  const formKey = state?.error ? state.error + (state.fields?.body ?? "") : "fresh";
  return (
    <form key={formKey} action={action} className="mt-6 grid gap-2 border-t-2 border-line pt-5">
      <FormNote state={state?.error ? state : undefined} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="hidden" name="project_id" value={projectId} />
        <textarea
          name="body"
          required
          maxLength={5000}
          rows={2}
          defaultValue={state?.fields?.body}
          className="input flex-1 !min-h-0"
          aria-label="Message"
          placeholder={placeholder}
        />
        <Submit className="btn btn-ink self-end" pendingText="Sending…">Send message</Submit>
      </div>
    </form>
  );
}
