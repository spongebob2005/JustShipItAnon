import type { Metadata } from "next";
import Link from "next/link";
import { setLeadStatus } from "@/app/actions/leads";
import { Submit } from "@/components/forms";
import { ListFilters, Pager } from "@/components/list-controls";
import { LeadConvert } from "./lead-convert";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, leadCode, leadStatus } from "@/lib/format";
import { pageQuery, type SearchParams } from "@/lib/paging";
import { leadsPage } from "@/lib/queries";
import { LEAD_STATUSES } from "@/lib/types";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser("admin");
  const query = pageQuery(await searchParams, 20);
  const page = await leadsPage(query);
  const leads = page.rows;

  return (
    <>
      <PageHeader kicker="Briefs from /start" title="Leads">
        <Link href="/start" target="_blank" rel="noopener noreferrer" className="btn btn-sm">Open brief form ↗</Link>
      </PageHeader>
      <ListFilters
        path="/admin/leads"
        query={query}
        placeholder="Search names, emails, companies or briefs"
        statuses={LEAD_STATUSES.map((s) => ({ value: s, label: leadStatus[s].label }))}
      />
      {leads.length === 0 ? (
        <Empty>{query.q || query.status ? "No leads match." : "No briefs yet. Share your /start page."}</Empty>
      ) : (
        <div className="grid gap-4">
          {leads.map((l) => {
            const st = leadStatus[l.status];
            return (
              <article key={l.id} className="card grid gap-4 p-5 grid-cols-1 md:grid-cols-[1fr_16rem]">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-xs text-signal">{leadCode(l.id)}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <span className="label">{ago(l.created_at)}</span>
                  </div>
                  <h2 className="mt-2 text-xl font-bold">
                    {l.name} {l.company && <span className="font-normal text-muted">· {l.company}</span>}
                  </h2>
                  <a href={`mailto:${l.email}`} className="font-mono text-sm text-info underline">{l.email}</a>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {[l.project_type, l.budget, l.timeline].filter(Boolean).map((t) => (
                      <span key={t} className="border-2 border-ink px-2 py-0.5 font-semibold">{t}</span>
                    ))}
                  </div>
                  <p className="mt-4 whitespace-pre-line text-sm text-ink-2">{l.details}</p>
                </div>
                <div className="grid content-start gap-3 border-t-2 border-line pt-4 md:border-l-2 md:border-t-0 md:pl-4 md:pt-0">
                  <form action={setLeadStatus} className="flex gap-2">
                    <input type="hidden" name="id" value={l.id} />
                    <select key={l.status} name="status" defaultValue={l.status} className="input !py-1 text-sm">
                      {LEAD_STATUSES.map((s) => <option key={s} value={s}>{leadStatus[s].label}</option>)}
                    </select>
                    <Submit className="btn btn-sm" pendingText="…">Set</Submit>
                  </form>
                  <LeadConvert leadId={l.id} clientId={l.converted_user_id} />
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Pager path="/admin/leads" page={page} query={query} />
    </>
  );
}
