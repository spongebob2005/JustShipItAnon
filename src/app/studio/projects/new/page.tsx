import type { Metadata } from "next";
import Link from "next/link";
import { createProject } from "@/app/actions/projects";
import { Submit } from "@/components/forms";
import { Empty, PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { projectStatus } from "@/lib/format";
import { clientOptions } from "@/lib/queries";
import { PROJECT_STATUSES } from "@/lib/types";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const user = await requireUser("studio");
  const clients = await clientOptions(user.id);
  const { client } = await searchParams;

  return (
    <>
      <PageHeader kicker="Open a new shipment" title="New project" />
      {clients.length === 0 ? (
        <Empty>
          You need a client first. <Link href="/studio/clients" className="font-semibold underline">Invite a client →</Link>
        </Empty>
      ) : (
        <Section title="Project details" className="max-w-3xl">
          <form action={createProject} className="grid gap-4">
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
              <textarea name="summary" maxLength={4000} rows={3} className="input" />
            </label>
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-4">
              <label className="field">
                <span className="label">Status</span>
                <select name="status" defaultValue="intake" className="input">
                  {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{projectStatus[s].label}</option>)}
                </select>
              </label>
              <label className="field">
                <span className="label">Budget</span>
                <input name="budget" inputMode="decimal" className="input" placeholder="3500" />
              </label>
              <label className="field">
                <span className="label">Start</span>
                <input name="start_date" type="date" className="input" />
              </label>
              <label className="field">
                <span className="label">Target ship</span>
                <input name="due_date" type="date" className="input" />
              </label>
            </div>
            <label className="field">
              <span className="label">Milestones (one per line, optional)</span>
              <textarea
                name="milestones"
                rows={5}
                className="input font-mono text-sm"
                defaultValue={"Discovery & scope\nDesign\nBuild\nQA & launch"}
              />
            </label>
            <div><Submit pendingText="Creating…">Create project →</Submit></div>
          </form>
        </Section>
      )}
    </>
  );
}
