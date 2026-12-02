import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Empty, PageHeader, Progress, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, day, invoiceStatus, money, pct, projectCode, projectStatus } from "@/lib/format";
import { invoicesFor, listProjects, recentActivity } from "@/lib/queries";
import { site } from "@/content/site";

export const metadata: Metadata = { title: "My projects" };

export default async function PortalHome() {
  const user = await requireUser("client");
  const projects = listProjects(user);
  const dueInvoices = invoicesFor(user).filter((i) => i.status === "sent");
  const waiting = projects.reduce((n, p) => n + p.awaiting_review, 0);
  const activity = recentActivity(user, 8);

  return (
    <>
      <PageHeader kicker={user.company ?? "Client portal"} title={`Hi, ${user.name.split(" ")[0]}.`} />

      {(waiting > 0 || dueInvoices.length > 0) && (
        <div className="mb-8 border-2 border-ink bg-signal p-4 text-white">
          <p className="display text-lg">Waiting on you</p>
          <ul className="mt-2 space-y-1 text-sm">
            {projects.filter((p) => p.awaiting_review > 0).map((p) => (
              <li key={p.id}>
                → <Link href={`/portal/projects/${p.id}`} className="font-semibold underline">{p.name}</Link>: {p.awaiting_review} deliverable{p.awaiting_review > 1 ? "s" : ""} to review
              </li>
            ))}
            {dueInvoices.map((i) => (
              <li key={i.id}>
                → <Link href={`/invoices/${i.id}`} className="font-semibold underline">{i.title}</Link> ({money(i.amount_cents)}){i.due_date ? ` due ${day(i.due_date)}` : " is due"}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-8 xl:grid-cols-[2.2fr_1fr]">
        <div>
          {projects.length === 0 ? (
            <Empty>
              No projects yet. Once we kick off, your tracking page appears here. Questions? <a className="underline" href={`mailto:${site.email}`}>{site.email}</a>
            </Empty>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {projects.map((p) => {
                const progress = pct(p.milestones_done, p.milestones_total);
                const st = projectStatus[p.status];
                return (
                  <Link key={p.id} href={`/portal/projects/${p.id}`} className="card group block p-5 transition-transform hover:-translate-y-1 hover:shadow-[5px_5px_0_var(--ink)]">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-signal">{projectCode(p.id)}</span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    <h2 className="display mt-4 text-2xl group-hover:text-signal">{p.name}</h2>
                    {p.summary && <p className="mt-2 line-clamp-2 text-sm text-ink-2">{p.summary}</p>}
                    <div className="mt-5 flex items-center gap-2">
                      <Progress value={progress} />
                      <span className="font-mono text-xs font-bold">{progress}%</span>
                    </div>
                    <div className="mt-3 flex justify-between text-xs">
                      <span className="label">Ship date {day(p.due_date)}</span>
                      {p.awaiting_review > 0 && <span className="font-bold text-signal">{p.awaiting_review} to review</span>}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        <div className="space-y-8">
          <Section title="Latest updates">
            {activity.length === 0 ? (
              <Empty>Nothing yet.</Empty>
            ) : (
              <ul className="space-y-3">
                {activity.map((a) => (
                  <li key={a.id} className="text-sm">
                    <p>{a.message}</p>
                    <p className="label">{a.project_name} · {ago(a.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {dueInvoices.length > 0 && (
            <Section title="Due invoices">
              <ul className="space-y-2 text-sm">
                {dueInvoices.map((i) => (
                  <li key={i.id} className="flex justify-between gap-2">
                    <Link href={`/invoices/${i.id}`} className="hover:text-signal">{i.title}</Link>
                    <span className="flex items-center gap-2 font-mono font-bold">{money(i.amount_cents)} <Badge tone={invoiceStatus[i.status].tone}>{invoiceStatus[i.status].label}</Badge></span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
