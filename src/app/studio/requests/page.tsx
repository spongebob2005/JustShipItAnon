import type { Metadata } from "next";
import Link from "next/link";
import { acceptRequest, declineRequest } from "@/app/actions/requests";
import { BriefText } from "@/components/brief-text";
import { StatefulForm, Submit } from "@/components/forms";
import { LimitNotice } from "@/components/plan-notice";
import { Badge, Empty, PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, day, requestStatus } from "@/lib/format";
import { atLimit, planOf } from "@/lib/plans";
import { profileOf } from "@/lib/profiles";
import { requestsFor } from "@/lib/requests";
import { ReportRequest } from "./report-request";

export const metadata: Metadata = { title: "Requests" };

export default async function RequestsPage() {
  const dev = await requireUser("studio");
  const [{ waiting, answered }, plan, profile] = await Promise.all([requestsFor(dev.id), planOf(dev.id), profileOf(dev.id)]);
  return (
    <>
      <PageHeader kicker="From your public page" title="Requests" />
      {waiting.length > 0 && atLimit(plan) && <LimitNotice />}
      <div className="grid gap-8 grid-cols-1">
        {waiting.length === 0 ? (
          <Empty>
            No requests waiting.{" "}
            {profile?.public ? "Share your page to get some: people can send you a project from it." : "Make your profile public to get a page people can send you a project from."}{" "}
            <Link href="/studio/profile" className="font-semibold underline underline-offset-2">Open Profile</Link>
          </Empty>
        ) : (
          <ul className="grid gap-6">
            {waiting.map((r) => (
              <li key={r.id} className="card grid gap-6 p-5 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <div className="min-w-0">
                  <p className="mb-3 text-sm text-muted [overflow-wrap:anywhere]">
                    <span className="font-semibold text-ink">{r.client_name}</span> · <a href={`mailto:${encodeURIComponent(r.client_email)}`} className="underline underline-offset-2">{r.client_email}</a> · {ago(r.created_at)}
                  </p>
                  <BriefText brief={r} />
                </div>
                <div className="grid content-start gap-4 border-line max-lg:border-t-2 max-lg:pt-4 lg:border-l-2 lg:pl-5">
                  <StatefulForm action={acceptRequest} hidden={{ id: r.id }} submit={<Submit pendingText="Accepting…">Accept</Submit>}>
                    <p className="text-xs text-muted">Makes them your client and starts the project from this brief. Answer by {day(r.expires_at)}.</p>
                  </StatefulForm>
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold underline underline-offset-2">Decline</summary>
                    <StatefulForm action={declineRequest} hidden={{ id: r.id }} className="mt-3 grid gap-3" submit={<Submit className="btn btn-sm" pendingText="Declining…">Decline request</Submit>}>
                      <label className="field">
                        <span className="label">Note to them (optional)</span>
                        <textarea name="note" maxLength={500} rows={3} placeholder="Booked until May, sorry." className="input" />
                      </label>
                    </StatefulForm>
                  </details>
                  <ReportRequest id={r.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {answered.length > 0 && (
          <Section title="Earlier">
            <ul className="divide-y-2 divide-line">
              {answered.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="font-semibold">{r.project_id ? <Link href={`/studio/projects/${r.project_id}`} className="underline underline-offset-2">{r.name}</Link> : r.name}</p>
                    <p className="text-muted">{r.client_name} · {ago(r.created_at)}</p>
                    <div className="mt-1"><ReportRequest id={r.id} /></div>
                  </div>
                  <Badge tone={requestStatus[r.status].tone}>{requestStatus[r.status].label}</Badge>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}
