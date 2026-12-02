import type { Metadata } from "next";
import Link from "next/link";
import { ProjectTable } from "@/components/project-table";
import { Empty, PageHeader, Section, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, money } from "@/lib/format";
import { adminStats, listProjects, recentActivity } from "@/lib/queries";

export const metadata: Metadata = { title: "Studio overview" };

export default async function AdminHome() {
  const user = await requireUser("admin");
  const stats = adminStats();
  const projects = listProjects(user);
  const activity = recentActivity(user);

  return (
    <>
      <PageHeader kicker="Studio control room" title={`Morning, ${user.name.split(" ")[0]}.`}>
        <Link href="/admin/projects/new" className="btn btn-signal">+ New project</Link>
      </PageHeader>

      <div className="mb-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Active projects" value={stats.active} />
        <Stat label="Waiting on clients" value={stats.awaitingReview} hint="deliverables in review" />
        <Stat label="Changes requested" value={stats.changesRequested} hint="need a new version" accent={stats.changesRequested > 0} />
        <Stat label="Outstanding" value={money(stats.outstandingCents)} hint={`${money(stats.paidCents)} collected`} />
        <Link href="/admin/leads" className="block"><Stat label="New leads" value={stats.newLeads} hint="from the brief form →" /></Link>
      </div>

      <div className="grid gap-8 xl:grid-cols-[2.2fr_1fr]">
        <div>
          <h2 className="label mb-3 !text-ink">All projects</h2>
          <ProjectTable projects={projects} base="/admin/projects" />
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
