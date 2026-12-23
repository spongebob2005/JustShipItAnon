import type { Metadata } from "next";
import Link from "next/link";
import { deleteTemplate } from "@/app/actions/plans";
import { createProject } from "@/app/actions/projects";
import { ConfirmButton, Submit } from "@/components/forms";
import { LimitNotice } from "@/components/plan-notice";
import { Empty, PageHeader, Section } from "@/components/ui";
import { FIRST_DAY, LAST_DAY } from "@/lib/dates";
import { requireUser } from "@/lib/auth";
import { projectStatus } from "@/lib/format";
import { atLimit, isActive, planOf } from "@/lib/plans";
import { clientOptions, templatesOf } from "@/lib/queries";
import { PROJECT_STATUSES } from "@/lib/types";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ client?: string; template?: string }> }) {
  const user = await requireUser("studio");
  const [clients, plan] = await Promise.all([clientOptions(user.id), planOf(user.id)]);
  const { client, template: templateId } = await searchParams;
  const full = atLimit(plan);
  const statuses = full ? PROJECT_STATUSES.filter((s) => !isActive(s)) : PROJECT_STATUSES;
  const templates = plan.pro ? await templatesOf(user.id) : [];
  const template = templates.find((t) => String(t.id) === templateId);

  return (
    <>
      <PageHeader kicker="Open a new shipment" title="New project" />
      {full && <LimitNotice />}
      {templates.length > 0 && clients.length > 0 && (
        <Section title="Start from a template" className="mb-6 max-w-3xl">
          <ul className="space-y-2">
            {templates.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/studio/projects/new?${new URLSearchParams({ template: String(t.id), ...(client ? { client } : {}) })}`}
                  aria-current={t.id === template?.id ? "true" : undefined}
                  className={`min-w-0 break-words text-sm font-semibold hover:text-signal-text ${t.id === template?.id ? "text-signal-text" : "underline underline-offset-2"}`}
                >
                  {t.name}{t.id === template?.id ? " (filled in below)" : ""}
                </Link>
                <form action={deleteTemplate}>
                  <input type="hidden" name="id" value={t.id} />
                  <ConfirmButton message={`Delete the template "${t.name}"? Projects made from it stay.`}>Delete</ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {clients.length === 0 ? (
        <Empty>
          You need a client first. <Link href="/studio/clients" className="font-semibold underline">Invite a client →</Link>
        </Empty>
      ) : (
        <Section title="Project details" className="max-w-3xl">
          <form key={template?.id ?? "blank"} action={createProject} className="grid gap-4">
            <label className="field">
              <span className="label">Project name *</span>
              <input name="name" required minLength={2} maxLength={160} className="input" placeholder="e.g. Booking MVP" />
            </label>
            <label className="field">
              <span className="label">Client *</span>
              <select name="client_id" required defaultValue={client ?? ""} className="input">
                <option value="" disabled>Choose a client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.company ? `${c.company} (${c.name})` : c.name} · {c.email}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="label">Summary (the client sees this)</span>
              <textarea name="summary" maxLength={4000} rows={3} defaultValue={template?.summary ?? ""} className="input" />
            </label>
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-4">
              <label className="field">
                <span className="label">Status</span>
                <select name="status" defaultValue={full ? "paused" : "intake"} className="input">
                  {statuses.map((s) => <option key={s} value={s}>{projectStatus[s].label}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="label">Budget</span>
                <input name="budget" inputMode="decimal" className="input" placeholder="3500" />
              </label>
              <label className="field">
                <span className="label">Start</span>
                <input name="start_date" type="date" min={FIRST_DAY} max={LAST_DAY} className="input" />
              </label>
              <label className="field">
                <span className="label">Target ship</span>
                <input name="due_date" type="date" min={FIRST_DAY} max={LAST_DAY} className="input" />
              </label>
            </div>
            <label className="field">
              <span className="label">Milestones (one per line, optional)</span>
              <textarea
                name="milestones"
                rows={5}
                className="input font-mono text-sm"
                defaultValue={template ? template.milestones : "Discovery & scope\nDesign\nBuild\nQA & launch"}
              />
            </label>
            <div><Submit pendingText="Creating…">Create project →</Submit></div>
          </form>
        </Section>
      )}
    </>
  );
}
