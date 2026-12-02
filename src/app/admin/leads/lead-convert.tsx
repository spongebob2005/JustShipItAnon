"use client";

import Link from "next/link";
import { useActionState } from "react";
import { convertLead } from "@/app/actions/leads";
import { FormNote, SecretReveal, Submit } from "@/components/forms";

/**
 * One component for both states (not converted / converted) so the one-time password
 * survives the re-render that follows a successful conversion.
 */
export function LeadConvert({ leadId, clientId }: { leadId: number; clientId: number | null }) {
  const [state, action] = useActionState(convertLead, undefined);
  return (
    <div className="grid gap-3">
      <SecretReveal state={state} />
      {clientId ? (
        <Link href={`/admin/projects/new?client=${clientId}`} className="btn btn-sm btn-ink">+ Open a project</Link>
      ) : (
        <form action={action} className="grid gap-2">
          <input type="hidden" name="id" value={leadId} />
          <FormNote state={state} />
          <Submit className="btn btn-sm btn-signal w-full" pendingText="Converting…">Convert to client</Submit>
        </form>
      )}
    </div>
  );
}
