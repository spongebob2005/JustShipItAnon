import type { Metadata } from "next";
import Link from "next/link";
import { discardDraft, withdrawRequest } from "@/app/actions/requests";
import { nowAndNext, ShipmentTrack } from "@/components/shipment-track";
import { ConfirmButton } from "@/components/forms";
import { Badge, Progress } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, day, money, pct, projectCode, projectStatus, requestStatus } from "@/lib/format";
import { invoicesFor, listProjects, milestonesByProject, recentActivity, reviewsWaiting } from "@/lib/queries";
import { currentDraft, requestsBy } from "@/lib/requests";

export const metadata: Metadata = { title: "Overview" };

export default async function PortalHome({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const user = await requireUser("portal");
  const [projects, milestones, reviews, invoices, activity, requests, draft] = await Promise.all([
    listProjects(user, "portal"),
    milestonesByProject(user.id),
    reviewsWaiting(user.id),
    invoicesFor(user),
    recentActivity(user, "portal", 10),
    requestsBy(user.id),
    currentDraft(user.id),
  ]);
  const justSent = (await searchParams).request === "sent" && requests.some((r) => r.status === "waiting");
  const reusable = requests.some((r) => r.status === "declined" || r.status === "withdrawn" || r.status === "expired");
  const dueInvoices = invoices.filter((i) => i.status === "sent");
  const active = projects.filter((p) => p.status !== "shipped");
  const waiting = reviews.length + dueInvoices.length;

  const summary =
    projects.length === 0
      ? requests.some((r) => r.status === "waiting")
        ? "Your request is with the developer. If they accept, the project shows up here."
        : "Your projects will show up here once we kick off."
      : [
          active.length === 0 ? "Everything has shipped." : `${active.length} project${active.length > 1 ? "s" : ""} on the way.`,
          waiting === 0 ? "Nothing needs you right now." : `${waiting} thing${waiting > 1 ? "s" : ""} need${waiting > 1 ? "" : "s"} you.`,
        ].join(" ");

  return (
    <div className="space-y-12">
      <header>
        <h1 className="display text-4xl sm:text-5xl">Hi, {user.name.split(" ")[0]}.</h1>
        <p className="mt-3 text-lg text-ink-2">{summary}</p>
      </header>

      {justSent && (
        <p role="status" className="border-2 border-good bg-card px-4 py-3 text-sm font-semibold">Request sent. We&apos;ll email you when they answer.</p>
      )}
      {draft && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-2 border-signal bg-signal/10 px-4 py-3 text-sm font-semibold [overflow-wrap:anywhere]">
          <p>Your request to {draft.developer_name} isn&apos;t sent yet.</p>
          <Link href="/request" className="underline underline-offset-2 hover:text-signal-text">Check it and send</Link>
          <form action={discardDraft}><button className="underline underline-offset-2 hover:text-signal-text">Discard</button></form>
        </div>
      )}

      {waiting > 0 && (
        <section aria-labelledby="needs-you">
          <h2 id="needs-you" className="text-lg font-bold">Needs you</h2>
          <ul className="mt-3 divide-y-2 divide-ink border-2 border-ink bg-card shadow-[5px_5px_0_var(--signal)]">
            {reviews.map((d) => (
              <li key={`d${d.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-semibold">
                    Review {d.title}
                    {d.version > 1 && <span className="font-normal text-muted"> (version {d.version})</span>}
                  </p>
                  <p className="text-sm text-muted">{d.project_name}, sent {ago(d.created_at)}</p>
                </div>
                <Link href={`/portal/projects/${d.project_id}?tab=deliverables#deliverable-${d.id}`} className="btn btn-signal btn-sm">
                  Review
                </Link>
              </li>
            ))}
            {dueInvoices.map((i) => (
              <li key={`i${i.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-semibold">Pay {i.title}</p>
                  <p className="text-sm text-muted">
                    {i.project_name}, {i.due_date ? `due ${day(i.due_date)}` : "due now"}
                  </p>
                </div>
                <span className="font-mono font-bold">{money(i.amount_cents)}</span>
                <Link href={`/invoices/${i.id}`} className="btn btn-ink btn-sm">Pay invoice</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {requests.length > 0 && (
        <section aria-labelledby="requests">
          <h2 id="requests" className="text-lg font-bold">Your requests</h2>
          <ul className="mt-3 divide-y-2 divide-line border-2 border-ink bg-card">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <div className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
                  <p className="font-semibold">
                    {r.project_id ? <Link href={`/portal/projects/${r.project_id}`} className="underline underline-offset-2 hover:text-signal-text">{r.name}</Link> : r.name}
                  </p>
                  <p className="text-sm text-muted">
                    To {r.developer_name}, {ago(r.created_at)}
                    {r.status === "waiting" && `. They have until ${day(r.expires_at)} to answer.`}
                  </p>
                  {r.note && <p className="mt-2 whitespace-pre-line border-l-2 border-line pl-3 text-sm">{r.note}</p>}
                </div>
                <Badge tone={requestStatus[r.status].tone}>{requestStatus[r.status].label}</Badge>
                {r.status === "waiting" && (
                  <form action={withdrawRequest}>
                    <input type="hidden" name="id" value={r.id} />
                    <ConfirmButton message={`Withdraw "${r.name}"? You can send the same brief to someone else.`} className="btn btn-sm">Withdraw</ConfirmButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
          {reusable && (
            <p className="mt-3 max-w-prose text-sm text-ink-2">
              Your brief is kept. To send it to someone else, open that developer&apos;s page, choose Request a project, then &ldquo;Use my last brief&rdquo;.
            </p>
          )}
        </section>
      )}

      <div className="grid gap-12 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-labelledby="projects">
          <h2 id="projects" className="text-lg font-bold">Projects</h2>
          {projects.length === 0 ? (
            <div className="mt-3 border-2 border-dashed border-ink-2 p-8">
              <p className="font-semibold">No projects yet.</p>
              <p className="mt-1 max-w-prose text-ink-2">
                When your developer starts a project with you, you&apos;ll see each milestone here as it&apos;s reached.
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-5">
              {projects.map((p) => {
                const stops = milestones.get(p.id) ?? [];
                const { now, next, finished } = nowAndNext(stops);
                const st = projectStatus[p.status];
                return (
                  <li key={p.id} className="card p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-signal-text">{projectCode(p.id)} · with {p.developer_name}</p>
                        <h3 className="display mt-1 text-2xl">
                          <Link href={`/portal/projects/${p.id}`} className="hover:text-signal-text">{p.name}</Link>
                        </h3>
                      </div>
                      <div className="flex items-center gap-3">
                        {p.awaiting_review > 0 && <span className="text-sm font-bold text-signal-text">{p.awaiting_review} to review</span>}
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                    </div>

                    {stops.length > 0 ? (
                      <div className="mt-6"><ShipmentTrack stops={stops} /></div>
                    ) : (
                      <div className="mt-5 flex items-center gap-3">
                        <Progress value={pct(p.milestones_done, p.milestones_total)} />
                      </div>
                    )}

                    <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t-2 border-line pt-4">
                      <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm sm:flex sm:gap-8">
                        <div>
                          <dt className="text-muted">{finished ? "Status" : "Working on"}</dt>
                          <dd className="font-semibold">{finished ? "All milestones done" : (now?.title ?? "Planning")}</dd>
                        </div>
                        {next && (
                          <div>
                            <dt className="text-muted">Then</dt>
                            <dd className="font-semibold">{next.title}</dd>
                          </div>
                        )}
                        <div>
                          <dt className="text-muted">{p.status === "shipped" ? "Shipped" : "Target ship date"}</dt>
                          <dd className="font-semibold">{day(p.due_date)}</dd>
                        </div>
                      </dl>
                      <Link href={`/portal/projects/${p.id}`} className="btn btn-sm">Open project</Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside aria-labelledby="updates">
          <h2 id="updates" className="text-lg font-bold">Latest updates</h2>
          {activity.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Updates from your developers appear here.</p>
          ) : (
            <ol className="mt-3 border-l-2 border-ink">
              {activity.map((a, i) => (
                <li key={a.id} className="relative pb-4 pl-5 last:pb-0">
                  <span className={`absolute -left-[5px] top-1.5 size-2 ${i === 0 ? "bg-signal" : "bg-ink"}`} aria-hidden />
                  <p className="text-sm">{a.message}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    <Link href={`/portal/projects/${a.project_id}`} className="hover:text-signal-text">{a.project_name}</Link>, {ago(a.created_at)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  );
}
