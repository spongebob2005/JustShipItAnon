import Link from "next/link";
import { listHref, type Page, type PageQuery } from "@/lib/paging";

/** Search box + optional status tabs for an admin list. A plain GET form, so it works without JavaScript. */
export function ListFilters({
  path,
  query,
  placeholder,
  statuses,
}: {
  path: string;
  query: PageQuery;
  placeholder: string;
  statuses?: { value: string; label: string }[];
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <form action={path} className="flex min-w-full flex-1 gap-2 sm:min-w-80">
        {query.status && <input type="hidden" name="status" value={query.status} />}
        <input type="search" name="q" defaultValue={query.q} placeholder={placeholder} maxLength={100} className="input flex-1 !py-1.5 text-sm" />
        <button className="btn btn-sm">Search</button>
        {query.q && <Link href={listHref(path, { status: query.status }, {})} className="btn btn-sm btn-ghost">Clear</Link>}
      </form>
      {statuses && (
        <nav className="flex flex-wrap gap-1 text-sm" aria-label="Filter by status">
          {[{ value: "", label: "All" }, ...statuses].map((s) => (
            <Link
              key={s.value}
              href={listHref(path, { q: query.q }, { status: s.value })}
              aria-current={query.status === s.value ? "page" : undefined}
              className={`border-2 px-2.5 py-1 font-semibold ${query.status === s.value ? "border-ink bg-ink text-paper" : "border-line hover:border-ink"}`}
            >
              {s.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

/** "Showing 51–100 of 3,002" with previous / next links. Hidden when everything fits on one page. */
export function Pager<T>({ path, page, query }: { path: string; page: Page<T>; query: PageQuery }) {
  if (page.total === 0) return null;
  const from = (page.page - 1) * page.limit + 1;
  const to = Math.min(page.total, page.page * page.limit);
  const keep = { q: query.q, status: query.status };
  if (from > page.total) {
    return (
      <p className="mt-4 text-sm text-muted">
        There&apos;s no page {page.page}. <Link href={listHref(path, keep, { page: 1 })} className="font-semibold underline">Go to the first page</Link>
      </p>
    );
  }
  return (
    <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pages">
      <span className="text-muted">
        Showing {from.toLocaleString("en-US")}–{to.toLocaleString("en-US")} of {page.total.toLocaleString("en-US")}
      </span>
      {page.pages > 1 && (
        <span className="flex items-center gap-2">
          {page.page > 1 ? <Link href={listHref(path, keep, { page: page.page - 1 })} className="btn btn-sm">← Previous</Link> : <span className="btn btn-sm opacity-40">← Previous</span>}
          <span className="font-mono text-xs">page {page.page} / {page.pages}</span>
          {page.page < page.pages ? <Link href={listHref(path, keep, { page: page.page + 1 })} className="btn btn-sm">Next →</Link> : <span className="btn btn-sm opacity-40">Next →</span>}
        </span>
      )}
    </nav>
  );
}
