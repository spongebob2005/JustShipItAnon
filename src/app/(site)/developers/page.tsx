import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ListFilters, Pager } from "@/components/list-controls";
import { Badge, Empty } from "@/components/ui";
import { directoryEnabled } from "@/lib/config";
import { money } from "@/lib/format";
import { pageQuery, type SearchParams } from "@/lib/paging";
import { listProfiles } from "@/lib/profiles";

export function generateMetadata(): Metadata {
  return directoryEnabled() ? { title: "Developers", description: "Freelance developers who run their projects on JustShipItAnon." } : {};
}

/** Off unless DIRECTORY_ENABLED=1. */
export default async function DevelopersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  if (!directoryEnabled()) notFound();
  const query = pageQuery(await searchParams, 20);
  const page = await listProfiles(query);
  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto max-w-5xl px-5 py-12 [overflow-wrap:anywhere] sm:py-16">
        <h1 className="display text-4xl sm:text-5xl">Developers</h1>
        <p className="mt-3 max-w-prose text-ink-2">
          Freelance developers who run their projects here. They write their own pages and we don&apos;t check or recommend them. Open one to send a project request.
        </p>
        <div className="mt-8">
          <ListFilters path="/developers" query={query} placeholder="Search by name, headline or skill" />
        </div>
        {page.total === 0 ? (
          <Empty>{query.q ? `Nobody matches “${query.q}”.` : "Nobody is listed yet."}</Empty>
        ) : (
          <ul className="grid gap-4 grid-cols-1 md:grid-cols-2">
            {page.rows.map((p) => (
              <li key={p.user_id} className="card relative flex min-w-0 flex-col gap-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <p className="min-w-0 text-sm font-semibold text-ink-2">{p.name}</p>
                  <Badge tone={p.taking ? "good" : "muted"}>{p.taking ? "Taking new projects" : "Fully booked"}</Badge>
                </div>
                <h2 className="text-lg font-bold leading-snug">
                  {/* The link covers the whole card. */}
                  <Link href={`/d/${p.handle}`} className="after:absolute after:inset-0 hover:text-signal-text">{p.headline}</Link>
                </h2>
                {p.skills.length > 0 && <p className="text-sm text-muted">{p.skills.join(" · ")}</p>}
                {p.from_cents !== null && <p className="mt-auto text-sm">Projects from <strong className="font-mono">{money(p.from_cents)}</strong></p>}
              </li>
            ))}
          </ul>
        )}
        <Pager path="/developers" page={page} query={query} />
      </div>
    </section>
  );
}
