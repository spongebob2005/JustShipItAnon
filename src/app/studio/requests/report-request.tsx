import { reportRequest } from "@/app/actions/reports";
import { StatefulForm, Submit } from "@/components/forms";
import { REQUEST_REASONS } from "@/lib/reports";

export function ReportRequest({ id }: { id: number }) {
  return (
    <details>
      <summary className="cursor-pointer text-sm text-muted underline underline-offset-2">Report</summary>
      <StatefulForm action={reportRequest} hidden={{ id }} className="mt-3 grid gap-3" submit={<Submit className="btn btn-sm" pendingText="Sending…">Send report</Submit>}>
        <label className="field">
          <span className="label">What&apos;s wrong?</span>
          <select name="reason" required defaultValue="" className="input">
            <option value="" disabled>Pick one</option>
            {Object.entries(REQUEST_REASONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="label">Details (optional)</span>
          <textarea name="details" maxLength={2000} rows={3} className="input" />
        </label>
        <p className="text-xs text-muted">This tells us, not them. The request stays as it is.</p>
      </StatefulForm>
    </details>
  );
}
