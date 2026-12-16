import type { Metadata } from "next";
import Link from "next/link";
import { createClient, resetClientPassword } from "@/app/actions/clients";
import { StatefulForm, Submit } from "@/components/forms";
import { ListFilters, Pager } from "@/components/list-controls";
import { Empty, PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { day } from "@/lib/format";
import { pageQuery, type SearchParams } from "@/lib/paging";
import { clientsPage } from "@/lib/queries";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser("admin");
  const query = pageQuery(await searchParams, 50);
  const page = await clientsPage(query);
  const clients = page.rows;

  return (
    <>
      <PageHeader kicker={query.q ? `${page.total} matching accounts` : `${page.total} accounts`} title="Clients" />
      <div className="grid gap-8 grid-cols-1 lg:grid-cols-[1.8fr_1fr]">
        <div>
          <ListFilters path="/admin/clients" query={query} placeholder="Search names, emails or companies" />
          {clients.length === 0 ? (
            <Empty>{query.q ? "No clients match." : "No clients yet. Create one, or convert a lead."}</Empty>
          ) : (
            <div className="card relative overflow-x-auto">
              <table className="table min-w-[640px]">
                <thead>
                  <tr><th>Client</th><th>Email</th><th>Projects</th><th>Since</th><th /></tr>
                </thead>
                <tbody>
                  {clients.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <p className="font-bold">{c.company ?? c.name}</p>
                        {c.company && <p className="text-xs text-muted">{c.name}</p>}
                      </td>
                      <td className="font-mono text-xs">{c.email}</td>
                      <td>{c.project_count}</td>
                      <td className="font-mono text-xs">{day(c.created_at)}</td>
                      <td>
                        <div className="flex flex-col items-end gap-1">
                          <Link href={`/admin/projects/new?client=${c.id}`} className="btn btn-sm">+ Project</Link>
                          <details className="text-right">
                            <summary className="cursor-pointer text-xs text-muted hover:text-ink">Reset password</summary>
                            <div className="mt-2 w-64 text-left">
                              <StatefulForm action={resetClientPassword} hidden={{ id: c.id }} submit={<Submit className="btn btn-sm">Generate new password</Submit>} />
                            </div>
                          </details>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager path="/admin/clients" page={page} query={query} />
        </div>
        <Section title="New client account">
          <StatefulForm action={createClient} submit={<Submit pendingText="Creating…">Create account</Submit>}>
            <label className="field">
              <span className="label">Name *</span>
              <input name="name" required className="input" />
            </label>
            <label className="field">
              <span className="label">Email *</span>
              <input name="email" type="email" required className="input" />
            </label>
            <label className="field">
              <span className="label">Company</span>
              <input name="company" className="input" />
            </label>
            <p className="text-xs text-muted">A temporary password is generated. They can change it from their account page.</p>
          </StatefulForm>
        </Section>
      </div>
    </>
  );
}
