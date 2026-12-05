/** Query-string driven pagination and search for the admin lists (?page=2&q=acme&status=sent). */

export type SearchParams = Record<string, string | string[] | undefined>;

export type PageQuery = { page: number; limit: number; offset: number; q: string; status: string };

export type Page<T> = { rows: T[]; total: number; page: number; pages: number; limit: number };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function pageQuery(sp: SearchParams, limit: number): PageQuery {
  const page = Math.max(1, Math.min(100_000, Math.floor(Number(first(sp.page)) || 1)));
  return { page, limit, offset: (page - 1) * limit, q: first(sp.q).trim().slice(0, 100), status: first(sp.status).trim().slice(0, 40) };
}

export function toPage<T>(rows: T[], total: number, { page, limit }: PageQuery): Page<T> {
  return { rows, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}

/** A LIKE pattern matching `q` anywhere, with %, _ and \ in the input taken literally. Use with ESCAPE '\'. */
export const likeAny = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Builds a link to the same list with some params changed (empty values are dropped). */
export function listHref(path: string, current: Partial<Record<"q" | "status" | "page", string | number>>, change: Partial<Record<"q" | "status" | "page", string | number | null>>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...change })) if (v !== null && v !== undefined && v !== "" && !(k === "page" && Number(v) <= 1)) params.set(k, String(v));
  const s = params.toString();
  return s ? `${path}?${s}` : path;
}
