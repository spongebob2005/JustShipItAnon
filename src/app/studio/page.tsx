import type { Metadata } from "next";
import Link from "next/link";
import { ListFilters, Pager } from "@/components/list-controls";
import { ProjectTable } from "@/components/project-table";
import { Empty, PageHeader, Section, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, money, projectStatus } from "@/lib/format";
import { pageQuery, type SearchParams } from "@/lib/paging";
import { projectsPage, recentActivity, studioStats } from "@/lib/queries";
import { PROJECT_STATUSES } from "@/lib/types";

export const metadata: Metadata = { title: "Your studio" };

export default async function StudioHome({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser("studio");
  const query = pageQuery(await searchParams, 25);
  const [stats, projects, activity] = await Promise.all([studioStats(user.id), projectsPage(query, user.id), recentActivity(user, "studio")]);

  return (
    <>
      <PageHeader kicker="Your studio" title={`Hi, ${user.name.split(" ")[0]}.`}>
        <Link href="/studio/projects/new" className="btn btn-signal">+ New project</Link>
      </PageHeader>

      {!user.two_step && (
        <p role="alert" className="mb-6 border-2 border-signal bg-signal/10 px-4 py-3 text-sm font-semibold">
          Two-step sign-in is off, so your password alone opens your projects and your clients&apos; details.{" "}
          <Link href="/account" className="underline underline-offset-2 hover:text-signal-text">Turn it on in Account →</Link>
        </p>
      )}

      <div className="mb-10 grid gap-3 grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <Stat label="Active projects" value={stats.active} />
        <Stat label="Waiting on clients" value={stats.awaitingReview} hint="deliverables in review" />
        <Stat label="Changes requested" value={stats.changesRequested} hint="need a new version" accent={stats.changesRequested > 0} />
        <Stat label="Outstanding" value={money(stats.outstandingCents)} hint={`${money(stats.paidCents)} collected`} />
      </div>

      <div className="grid items-start gap-8 grid-cols-1 2xl:grid-cols-[minmax(0,2.6fr)_minmax(0,1fr)]">
        <div>
          <h2 className="label mb-3 !text-ink">Projects</h2>
          <ListFilters
            path="/studio"
            query={query}
            placeholder="Search projects or clients"
            statuses={PROJECT_STATUSES.map((s) => ({ value: s, label: projectStatus[s].label }))}
          />
          <ProjectTable projects={projects.rows} base="/studio/projects" />
          <Pager path="/studio" page={projects} query={query} />
        </div>
        <Section title="Latest activity">
          {activity.length === 0 ? (
            <Empty>Quiet so far.</Empty>
          ) : (
            <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2 2xl:grid-cols-1">
              {activity.map((a) => (
                <li key={a.id} className="text-sm">
                  <Link href={`/studio/projects/${a.project_id}`} className="font-semibold hover:text-signal-text">{a.project_name}</Link>
                  <p>{a.message}</p>
                  <p className="label">{a.actor_name ?? "System"} · {ago(a.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}
