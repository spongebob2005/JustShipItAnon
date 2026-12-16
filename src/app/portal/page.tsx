import type { Metadata } from "next";
import Link from "next/link";
import { nowAndNext, ShipmentTrack } from "@/components/shipment-track";
import { Badge, Progress } from "@/components/ui";
import { site } from "@/content/site";
import { requireUser } from "@/lib/auth";
import { ago, day, money, pct, projectCode, projectStatus } from "@/lib/format";
import { invoicesFor, listProjects, milestonesByProject, recentActivity, reviewsWaiting } from "@/lib/queries";

export const metadata: Metadata = { title: "Overview" };

export default async function PortalHome() {
  const user = await requireUser("client");
  const [projects, milestones, reviews, invoices, activity] = await Promise.all([
    listProjects(user),
    milestonesByProject(user.id),
    reviewsWaiting(user.id),
    invoicesFor(user),
    recentActivity(user, 10),
  ]);
  const dueInvoices = invoices.filter((i) => i.status === "sent");
  const active = projects.filter((p) => p.status !== "shipped");
  const waiting = reviews.length + dueInvoices.length;

  const summary =
    projects.length === 0
      ? "Your projects will show up here once we kick off."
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

      {waiting > 0 && (
        <section aria-labelledby="needs-you">
          <h2 id="needs-you" className="text-lg font-bold">Needs you</h2>
          <ul className="mt-3 divide-y-2 divide-ink border-2 border-ink bg-card shadow-[5px_5px_0_var(--signal)]">
            {reviews.map((d) => (
              <li key={`d${d.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1">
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
              <li key={`i${i.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1">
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

      <div className="grid gap-12 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-labelledby="projects">
          <h2 id="projects" className="text-lg font-bold">Projects</h2>
          {projects.length === 0 ? (
            <div className="mt-3 border-2 border-dashed border-ink-2 p-8">
              <p className="font-semibold">No projects yet.</p>
              <p className="mt-1 max-w-prose text-ink-2">
                When the studio starts your project, you&apos;ll see each milestone here as it&apos;s reached. Questions in the
                meantime? Email <a className="underline underline-offset-2" href={`mailto:${site.email}`}>{site.email}</a>.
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
                        <p className="font-mono text-xs font-semibold text-signal">{projectCode(p.id)}</p>
                        <h3 className="display mt-1 text-2xl">
                          <Link href={`/portal/projects/${p.id}`} className="hover:text-signal">{p.name}</Link>
                        </h3>
                      </div>
                      <div className="flex items-center gap-3">
                        {p.awaiting_review > 0 && <span className="text-sm font-bold text-signal">{p.awaiting_review} to review</span>}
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
            <p className="mt-3 text-sm text-muted">Updates from the studio appear here.</p>
          ) : (
            <ol className="mt-3 border-l-2 border-ink">
              {activity.map((a, i) => (
                <li key={a.id} className="relative pb-4 pl-5 last:pb-0">
                  <span className={`absolute -left-[5px] top-1.5 size-2 ${i === 0 ? "bg-signal" : "bg-ink"}`} aria-hidden />
                  <p className="text-sm">{a.message}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    <Link href={`/portal/projects/${a.project_id}`} className="hover:text-signal">{a.project_name}</Link>, {ago(a.created_at)}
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
