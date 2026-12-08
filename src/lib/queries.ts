import { notFound } from "next/navigation";
import { all, get, run, type SqlValue } from "./db";
import { likeAny, type Page, type PageQuery, toPage } from "./paging";
import {
  INVOICE_STATUSES,
  LEAD_STATUSES,
  PROJECT_STATUSES,
  type Activity,
  type Deliverable,
  type Invoice,
  type InvoiceStatus,
  type Lead,
  type Message,
  type Milestone,
  type Project,
  type ProjectRow,
  type User,
} from "./types";

const PROJECT_ROW = `
  SELECT p.*,
         u.name AS client_name, u.company AS client_company, u.email AS client_email,
         (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id) AS milestones_total,
         (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id AND m.done = 1) AS milestones_done,
         (SELECT COUNT(*) FROM deliverables d WHERE d.project_id = p.id AND d.status = 'in_review') AS awaiting_review
    FROM projects p JOIN users u ON u.id = p.client_id`;

export async function listProjects(user: User): Promise<ProjectRow[]> {
  return user.role === "admin"
    ? all<ProjectRow>(`${PROJECT_ROW} ORDER BY p.updated_at DESC`)
    : all<ProjectRow>(`${PROJECT_ROW} WHERE p.client_id = ? ORDER BY p.updated_at DESC`, user.id);
}

/** Returns the project only if this user may see it; 404s otherwise so ids can't be probed. */
export async function projectFor(user: User, id: number): Promise<ProjectRow> {
  if (!Number.isInteger(id)) notFound();
  const p = await get<ProjectRow>(`${PROJECT_ROW} WHERE p.id = ?`, id);
  if (!p || (user.role === "client" && p.client_id !== user.id)) notFound();
  return p;
}

export async function canAccessProject(user: User, projectId: number) {
  const p = await get<Project>("SELECT * FROM projects WHERE id = ?", projectId);
  return !!p && (user.role === "admin" || p.client_id === user.id);
}

export const milestonesOf = async (projectId: number) =>
  all<Milestone>("SELECT * FROM milestones WHERE project_id = ? ORDER BY position, id", projectId);

/** Milestones of a client's projects, grouped by project: one query for the whole portal overview. */
export async function milestonesByProject(clientId: number): Promise<Map<number, Milestone[]>> {
  const rows = await all<Milestone>(
    `SELECT m.* FROM milestones m JOIN projects p ON p.id = m.project_id
      WHERE p.client_id = ? ORDER BY m.project_id, m.position, m.id`,
    clientId,
  );
  const byProject = new Map<number, Milestone[]>();
  for (const m of rows) byProject.set(m.project_id, [...(byProject.get(m.project_id) ?? []), m]);
  return byProject;
}

/** Deliverables waiting on a client's review, newest first. */
export async function reviewsWaiting(clientId: number) {
  return all<Deliverable & { project_name: string }>(
    `SELECT d.*, p.name AS project_name FROM deliverables d JOIN projects p ON p.id = d.project_id
      WHERE p.client_id = ? AND d.status = 'in_review' ORDER BY d.created_at DESC LIMIT 20`,
    clientId,
  );
}

/**
 * The newest `limit` deliverables plus any still awaiting review (so they can always be approved),
 * newest first, and how many there are in all.
 */
export async function deliverablesOf(projectId: number, limit: number) {
  return {
    rows: await all<Deliverable>(
      `SELECT * FROM deliverables
        WHERE project_id = ?
          AND (status = 'in_review' OR id IN (SELECT id FROM deliverables WHERE project_id = ? ORDER BY created_at DESC, id DESC LIMIT ?))
        ORDER BY created_at DESC, id DESC`,
      projectId, projectId, limit,
    ),
    total: (await get<{ n: number }>("SELECT COUNT(*) AS n FROM deliverables WHERE project_id = ?", projectId))?.n ?? 0,
  };
}

/** Every deliverable title used on a project (for "same title = new version"). */
export const deliverableTitles = async (projectId: number) =>
  (await all<{ title: string }>("SELECT DISTINCT title FROM deliverables WHERE project_id = ? ORDER BY title", projectId)).map((r) => r.title);

/** The newest `limit` messages, oldest first (chat order), and how many there are in all. */
export async function messagesOf(projectId: number, limit: number) {
  return {
    rows: await all<Message>(
      `SELECT * FROM (
         SELECT m.*, u.name AS author_name, u.role AS author_role
           FROM messages m JOIN users u ON u.id = m.user_id
          WHERE m.project_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT ?
       ) ORDER BY created_at ASC, id ASC`,
      projectId,
      limit,
    ),
    total: (await get<{ n: number }>("SELECT COUNT(*) AS n FROM messages WHERE project_id = ?", projectId))?.n ?? 0,
  };
}

export const invoicesOf = async (projectId: number) =>
  all<Invoice>("SELECT * FROM invoices WHERE project_id = ? ORDER BY created_at DESC, id DESC", projectId);

export const activityOf = async (projectId: number, limit = 30) =>
  all<Activity>(
    `SELECT a.*, u.name AS actor_name FROM activity a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.project_id = ? ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    projectId,
    limit,
  );

export async function recentActivity(user: User, limit = 12) {
  const scope = user.role === "admin" ? "" : "WHERE p.client_id = ?";
  const params = user.role === "admin" ? [limit] : [user.id, limit];
  return all<Activity & { project_name: string }>(
    `SELECT a.*, u.name AS actor_name, p.name AS project_name
       FROM activity a JOIN projects p ON p.id = a.project_id LEFT JOIN users u ON u.id = a.user_id
       ${scope} ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    ...params,
  );
}

export type InvoiceRow = Invoice & { project_name: string; client_name: string; client_company: string | null; client_email: string; client_id: number };

export async function invoicesFor(user: User): Promise<InvoiceRow[]> {
  const base = `SELECT i.*, p.name AS project_name, p.client_id, u.name AS client_name, u.company AS client_company, u.email AS client_email
                  FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id`;
  return user.role === "admin"
    ? all<InvoiceRow>(`${base} ORDER BY i.created_at DESC`)
    : all<InvoiceRow>(`${base} WHERE p.client_id = ? AND i.status != 'draft' ORDER BY i.created_at DESC`, user.id);
}

export async function invoiceFor(user: User, id: number): Promise<InvoiceRow> {
  if (!Number.isInteger(id)) notFound();
  const inv = await get<InvoiceRow>(
    `SELECT i.*, p.name AS project_name, p.client_id, u.name AS client_name, u.company AS client_company, u.email AS client_email
       FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id WHERE i.id = ?`,
    id,
  );
  if (!inv) notFound();
  if (user.role === "client" && (inv.client_id !== user.id || inv.status === "draft")) notFound();
  return inv;
}


export async function adminStats() {
  const n = async (sql: string) => (await get<{ n: number }>(sql))?.n ?? 0;
  const [active, awaitingReview, changesRequested, outstandingCents, paidCents, newLeads] = await Promise.all([
    n("SELECT COUNT(*) AS n FROM projects WHERE status IN ('intake','building','review')"),
    n("SELECT COUNT(*) AS n FROM deliverables WHERE status = 'in_review'"),
    n(
      `SELECT COUNT(*) AS n FROM deliverables d WHERE d.status = 'changes_requested'
         AND NOT EXISTS (SELECT 1 FROM deliverables d2 WHERE d2.project_id = d.project_id AND d2.title = d.title AND d2.version > d.version)`,
    ),
    n("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM invoices WHERE status = 'sent'"),
    n("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM invoices WHERE status = 'paid'"),
    n("SELECT COUNT(*) AS n FROM leads WHERE status = 'new'"),
  ]);
  return { active, awaitingReview, changesRequested, outstandingCents, paidCents, newLeads };
}

export async function logActivity(projectId: number, userId: number | null, message: string) {
  const now = Date.now();
  await run("INSERT INTO activity (project_id, user_id, message, created_at) VALUES (?, ?, ?, ?)", projectId, userId, message, now);
  await run("UPDATE projects SET updated_at = ? WHERE id = ?", now, projectId);
}

/* ---------------- paginated admin lists ----------------
 * The admin pages used to render every row (30 MB of HTML for 5,000 leads), which blocked the
 * single Node thread for everyone. These return one page plus the total, filtered by ?q= and ?status=.
 */

type Filter = { where: string; params: SqlValue[] };

function filter(parts: [condition: string | false, ...params: SqlValue[]][]): Filter {
  const used = parts.filter(([c]) => c) as [string, ...SqlValue[]][];
  return { where: used.length ? `WHERE ${used.map(([c]) => c).join(" AND ")}` : "", params: used.flatMap(([, ...p]) => p) };
}
const oneOf = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);

export async function projectsPage(q: PageQuery): Promise<Page<ProjectRow>> {
  const like = likeAny(q.q);
  const f = filter([
    [!!q.q && "(p.name LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.company LIKE ? ESCAPE '\\')", like, like, like],
    [oneOf(PROJECT_STATUSES, q.status) && "p.status = ?", q.status],
  ]);
  const total = (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM projects p JOIN users u ON u.id = p.client_id ${f.where}`, ...f.params))?.n ?? 0;
  const rows = await all<ProjectRow>(`${PROJECT_ROW} ${f.where} ORDER BY p.updated_at DESC, p.id DESC LIMIT ? OFFSET ?`, ...f.params, q.limit, q.offset);
  return toPage(rows, total, q);
}

export async function invoicesPage(q: PageQuery): Promise<Page<InvoiceRow>> {
  const like = likeAny(q.q);
  const f = filter([
    [!!q.q && "(i.title LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.company LIKE ? ESCAPE '\\')", like, like, like, like],
    [oneOf(INVOICE_STATUSES, q.status) && "i.status = ?", q.status],
  ]);
  const from = "FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id";
  const total = (await get<{ n: number }>(`SELECT COUNT(*) AS n ${from} ${f.where}`, ...f.params))?.n ?? 0;
  const rows = await all<InvoiceRow>(
    `SELECT i.*, p.name AS project_name, p.client_id, u.name AS client_name, u.company AS client_company, u.email AS client_email
       ${from} ${f.where} ORDER BY i.created_at DESC, i.id DESC LIMIT ? OFFSET ?`,
    ...f.params, q.limit, q.offset,
  );
  return toPage(rows, total, q);
}

/** Sum of invoice amounts per status, across all invoices. */
export async function invoiceTotals(): Promise<Record<InvoiceStatus, number>> {
  const totals = { draft: 0, sent: 0, paid: 0 };
  for (const r of await all<{ status: InvoiceStatus; cents: number }>("SELECT status, SUM(amount_cents) AS cents FROM invoices GROUP BY status")) totals[r.status] = r.cents;
  return totals;
}

export async function leadsPage(q: PageQuery): Promise<Page<Lead>> {
  const like = likeAny(q.q);
  const f = filter([
    [!!q.q && "(name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\' OR details LIKE ? ESCAPE '\\')", like, like, like, like],
    [oneOf(LEAD_STATUSES, q.status) && "status = ?", q.status],
  ]);
  const total = (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM leads ${f.where}`, ...f.params))?.n ?? 0;
  const rows = await all<Lead>(`SELECT * FROM leads ${f.where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...f.params, q.limit, q.offset);
  return toPage(rows, total, q);
}

export async function clientsPage(q: PageQuery): Promise<Page<User & { project_count: number }>> {
  const like = likeAny(q.q);
  const f = filter([
    ["u.role = 'client'"],
    [!!q.q && "(u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.company LIKE ? ESCAPE '\\')", like, like, like],
  ]);
  const total = (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM users u ${f.where}`, ...f.params))?.n ?? 0;
  const rows = await all<User & { project_count: number }>(
    `SELECT u.id, u.email, u.name, u.company, u.role, u.created_at,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = u.id) AS project_count
       FROM users u ${f.where} ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
    ...f.params, q.limit, q.offset,
  );
  return toPage(rows, total, q);
}

/** Just what a "pick a client" dropdown needs (no per-client counts). */
export const clientOptions = async () =>
  all<Pick<User, "id" | "name" | "company" | "email">>(
    "SELECT id, name, company, email FROM users WHERE role = 'client' ORDER BY COALESCE(company, name) COLLATE NOCASE",
  );
