import { day, money } from "@/lib/format";
import type { Brief } from "@/lib/requests";

/** A project brief as its client wrote it. */
export function BriefText({ brief }: { brief: Brief }) {
  return (
    <div className="text-sm [overflow-wrap:anywhere]">
      <p className="text-base font-bold">{brief.name}</p>
      <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-line text-ink-2">{brief.details}</p>
      {(brief.budget_cents > 0 || brief.due_date) && (
        <p className="mt-3 border-t-2 border-line pt-2 font-semibold">
          {[brief.budget_cents > 0 && `Budget ${money(brief.budget_cents)}`, brief.due_date && `Needed by ${day(brief.due_date)}`].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}
