import type { Metadata } from "next";
import Link from "next/link";
import { ListFilters, Pager } from "@/components/list-controls";
import { ProjectTable } from "@/components/project-table";
import { Empty, PageHeader, Section, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, money, projectStatus } from "@/lib/format";
import { pageQuery, type SearchParams } from "@/lib/paging";
import { adminStats, projectsPage, recentActivity } from "@/lib/queries";
import { PROJECT_STATUSES } from "@/lib/types";

export const metadata: Metadata = { title: "Studio overview" };

export default async function AdminHome({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser("admin");
  const query = pageQuery(await searchParams, 25);
  const [stats, projects, activity] = await Promise.all([adminStats(), projectsPage(query), recentActivity(user)]);

  return (
    <>
      <PageHeader kicker="Studio control room" title={`Morning, ${user.name.split(" ")[0]}.`}>
        <Link href="/admin/projects/new" className="btn btn-signal">+ New project</Link>
      </PageHeader>

      {!user.two_step && (
        <p role="alert" className="mb-6 border-2 border-signal bg-signal/10 px-4 py-3 text-sm font-semibold">
          Two-step sign-in is off, so your password alone opens this dashboard.{" "}
          <Link href="/account" className="underline underline-offset-2 hover:text-signal">Turn it on in Account →</Link>
        </p>
      )}

      <div className="mb-10 grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Active projects" value={stats.active} />
        <Stat label="Waiting on clients" value={stats.awaitingReview} hint="deliverables in review" />
        <Stat label="Changes requested" value={stats.changesRequested} hint="need a new version" accent={stats.changesRequested > 0} />
        <Stat label="Outstanding" value={money(stats.outstandingCents)} hint={`${money(stats.paidCents)} collected`} />
        <Link href="/admin/leads" className="block"><Stat label="New leads" value={stats.newLeads} hint="from the brief form →" /></Link>
      </div>

      <div className="grid gap-8 grid-cols-1 xl:grid-cols-[2.2fr_1fr]">
        <div>
          <h2 className="label mb-3 !text-ink">Projects</h2>
          <ListFilters
            path="/admin"
            query={query}
            placeholder="Search projects or clients"
            statuses={PROJECT_STATUSES.map((s) => ({ value: s, label: projectStatus[s].label }))}
          />
          <ProjectTable projects={projects.rows} base="/admin/projects" />
          <Pager path="/admin" page={projects} query={query} />
        </div>
        <Section title="Latest activity">
          {activity.length === 0 ? (
            <Empty>Quiet so far.</Empty>
          ) : (
            <ul className="space-y-3">
              {activity.map((a) => (
                <li key={a.id} className="text-sm">
                  <Link href={`/admin/projects/${a.project_id}`} className="font-semibold hover:text-signal">{a.project_name}</Link>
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
