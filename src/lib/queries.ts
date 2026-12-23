import { notFound } from "next/navigation";
import { all, get, run, type SqlValue } from "./db";
import { likeAny, type Page, type PageQuery, toPage } from "./paging";
import {
  INVOICE_STATUSES,
    PROJECT_STATUSES,
  type Activity,
  type Deliverable,
  type Invoice,
  type InvoiceStatus,
  type Message,
  type Milestone,
  type Project,
  type ProjectRow,
  type Area,
  type User,
} from "./types";

const PROJECT_ROW = `
  SELECT p.*,
         u.name AS client_name, u.company AS client_company, u.email AS client_email,
         (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id) AS milestones_total,
         (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id AND m.done = 1) AS milestones_done,
         (SELECT COUNT(*) FROM deliverables d WHERE d.project_id = p.id AND d.status = 'in_review') AS awaiting_review
    FROM projects p JOIN users u ON u.id = p.client_id JOIN users dv ON dv.id = p.developer_id`;
// Every project row also names its developer.
const PROJECT_ROW_FULL = PROJECT_ROW.replace("SELECT p.*,", "SELECT p.*, dv.name AS developer_name,");

/** The projects a user sees in one area: the ones they run (studio) or the ones they're the client on (portal). */
export async function listProjects(user: User, area: Area): Promise<ProjectRow[]> {
  const who = area === "studio" ? "p.developer_id" : "p.client_id";
  return all<ProjectRow>(`${PROJECT_ROW_FULL} WHERE ${who} = ? ORDER BY p.updated_at DESC`, user.id);
}

/** The project, only if this user runs it (studio) or is its client (portal); 404s otherwise so ids can't be probed. */
export async function projectFor(user: User, id: number, area: Area): Promise<ProjectRow> {
  if (!Number.isInteger(id)) notFound();
  const p = await get<ProjectRow>(`${PROJECT_ROW_FULL} WHERE p.id = ?`, id);
  if (!p || (area === "studio" ? p.developer_id : p.client_id) !== user.id) notFound();
  return p;
}

/** For developer actions: the project, only if this user runs it. Anything else is "not found". */
export async function ownedProject(user: User, projectId: number): Promise<Project> {
  const p = Number.isInteger(projectId) ? await get<Project>("SELECT * FROM projects WHERE id = ?", projectId) : undefined;
  if (!p || p.developer_id !== user.id) notFound();
  return p;
}

const CHILD_TABLES = { milestone: "milestones", deliverable: "deliverables", invoice: "invoices" } as const;

/** For developer actions given a milestone, deliverable or invoice id: its project, only if this user runs it. */
export async function ownedProjectOf(kind: keyof typeof CHILD_TABLES, id: number, user: User): Promise<Project> {
  const row = Number.isInteger(id) ? await get<{ project_id: number }>(`SELECT project_id FROM ${CHILD_TABLES[kind]} WHERE id = ?`, id) : undefined;
  if (!row) notFound();
  return ownedProject(user, row.project_id);
}

/** Either side of a project (its developer or its client), e.g. for messages. */
export async function canAccessProject(user: User, projectId: number) {
  const p = await get<Project>("SELECT * FROM projects WHERE id = ?", projectId);
  return !!p && (p.developer_id === user.id || p.client_id === user.id);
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
         SELECT m.*, u.name AS author_name, (m.user_id = p.developer_id) AS author_is_developer
           FROM messages m JOIN users u ON u.id = m.user_id JOIN projects p ON p.id = m.project_id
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

export async function recentActivity(user: User, area: Area, limit = 12) {
  const scope = area === "studio" ? "WHERE p.developer_id = ?" : "WHERE p.client_id = ?";
  const params = [user.id, limit];
  return all<Activity & { project_name: string }>(
    `SELECT a.*, u.name AS actor_name, p.name AS project_name
       FROM activity a JOIN projects p ON p.id = a.project_id LEFT JOIN users u ON u.id = a.user_id
       ${scope} ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    ...params,
  );
}

export type InvoiceRow = Invoice & {
  project_name: string;
  client_name: string;
  client_company: string | null;
  client_email: string;
  client_id: number;
  developer_id: number;
  developer_suspended: number;
} & IssuerDetails;

/** What a developer puts on their invoices (Account → Invoice details). Never their sign-in email. */
export type IssuerDetails = {
  /** Business name if set, else the developer's own name. */
  issuer_name: string;
  issuer_email: string | null;
  issuer_address: string | null;
  issuer_tax_id: string | null;
  /** Used only while the developer is on Pro. */
  accent_color: string | null;
  payment_link: string | null;
  payment_note: string | null;
};

const INVOICE_ROW = `SELECT i.*, p.name AS project_name, p.client_id, p.developer_id, (dv.suspended_at IS NOT NULL) AS developer_suspended, u.name AS client_name, u.company AS client_company, u.email AS client_email,
                              COALESCE(dv.business_name, dv.name) AS issuer_name, dv.contact_email AS issuer_email, dv.invoice_address AS issuer_address,
                              dv.tax_id AS issuer_tax_id, dv.accent_color, dv.payment_link, dv.payment_note
                       FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id JOIN users dv ON dv.id = p.developer_id`;

/** A client's invoices from every developer they work with (sent and paid; drafts stay private). */
export async function invoicesFor(user: User): Promise<InvoiceRow[]> {
  return all<InvoiceRow>(`${INVOICE_ROW} WHERE p.client_id = ? AND i.status != 'draft' ORDER BY i.created_at DESC`, user.id);
}

export async function invoiceFor(user: User, id: number): Promise<InvoiceRow> {
  if (!Number.isInteger(id)) notFound();
  const inv = await get<InvoiceRow>(`${INVOICE_ROW} WHERE i.id = ?`, id);
  if (!inv) notFound();
  const mine = inv.developer_id === user.id || (inv.client_id === user.id && inv.status !== "draft");
  if (!mine) notFound();
  return inv;
}


/** The numbers on a developer's overview, for their own projects only. */
export async function studioStats(developerId: number) {
  const n = async (sql: string) => (await get<{ n: number }>(sql, developerId))?.n ?? 0;
  const mine = "project_id IN (SELECT id FROM projects WHERE developer_id = ?)";
  const [active, awaitingReview, changesRequested, outstandingCents, paidCents] = await Promise.all([
    n("SELECT COUNT(*) AS n FROM projects WHERE developer_id = ? AND status IN ('intake','building','review')"),
    n(`SELECT COUNT(*) AS n FROM deliverables WHERE ${mine} AND status = 'in_review'`),
    n(
      `SELECT COUNT(*) AS n FROM deliverables d WHERE d.${mine} AND d.status = 'changes_requested'
         AND NOT EXISTS (SELECT 1 FROM deliverables d2 WHERE d2.project_id = d.project_id AND d2.title = d.title AND d2.version > d.version)`,
    ),
    n(`SELECT COALESCE(SUM(amount_cents), 0) AS n FROM invoices WHERE ${mine} AND status = 'sent'`),
    n(`SELECT COALESCE(SUM(amount_cents), 0) AS n FROM invoices WHERE ${mine} AND status = 'paid'`),
  ]);
  return { active, awaitingReview, changesRequested, outstandingCents, paidCents };
}

export async function logActivity(projectId: number, userId: number | null, message: string) {
  const now = Date.now();
  await run("INSERT INTO activity (project_id, user_id, message, created_at) VALUES (?, ?, ?, ?)", projectId, userId, message, now);
  await run("UPDATE projects SET updated_at = ? WHERE id = ?", now, projectId);
}

/* ---------------- paginated developer lists ----------------
 * One page plus the total, filtered by ?q= and ?status=, always within one developer's own work.
 */

type Filter = { where: string; params: SqlValue[] };

function filter(parts: [condition: string | false, ...params: SqlValue[]][]): Filter {
  const used = parts.filter(([c]) => c) as [string, ...SqlValue[]][];
  return { where: used.length ? `WHERE ${used.map(([c]) => c).join(" AND ")}` : "", params: used.flatMap(([, ...p]) => p) };
}
const oneOf = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);

export async function projectsPage(q: PageQuery, developerId: number): Promise<Page<ProjectRow>> {
  const like = likeAny(q.q);
  const f = filter([
    ["p.developer_id = ?", developerId],
    [!!q.q && "(p.name LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.company LIKE ? ESCAPE '\\')", like, like, like],
    [oneOf(PROJECT_STATUSES, q.status) && "p.status = ?", q.status],
  ]);
  const total = (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM projects p JOIN users u ON u.id = p.client_id ${f.where}`, ...f.params))?.n ?? 0;
  const rows = await all<ProjectRow>(`${PROJECT_ROW_FULL} ${f.where} ORDER BY p.updated_at DESC, p.id DESC LIMIT ? OFFSET ?`, ...f.params, q.limit, q.offset);
  return toPage(rows, total, q);
}

export async function invoicesPage(q: PageQuery, developerId: number): Promise<Page<InvoiceRow>> {
  const like = likeAny(q.q);
  const f = filter([
    ["p.developer_id = ?", developerId],
    [!!q.q && "(i.title LIKE ? ESCAPE '\\' OR p.name LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.company LIKE ? ESCAPE '\\')", like, like, like, like],
    [oneOf(INVOICE_STATUSES, q.status) && "i.status = ?", q.status],
  ]);
  const from = "FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id";
  const total = (await get<{ n: number }>(`SELECT COUNT(*) AS n ${from} ${f.where}`, ...f.params))?.n ?? 0;
  const rows = await all<InvoiceRow>(
    `SELECT i.*, p.name AS project_name, p.client_id, p.developer_id, u.name AS client_name, u.company AS client_company, u.email AS client_email
       ${from} ${f.where} ORDER BY i.created_at DESC, i.id DESC LIMIT ? OFFSET ?`,
    ...f.params, q.limit, q.offset,
  );
  return toPage(rows, total, q);
}

/** Every invoice of a developer, drafts included, newest first (for the CSV download). */
export const allInvoicesOf = (developerId: number) =>
  all<InvoiceRow>(`${INVOICE_ROW} WHERE p.developer_id = ? ORDER BY i.created_at DESC, i.id DESC`, developerId);

export type ProjectTemplate = { id: number; name: string; summary: string | null; milestones: string };

export const templatesOf = (developerId: number) =>
  all<ProjectTemplate>("SELECT id, name, summary, milestones FROM project_templates WHERE developer_id = ? ORDER BY name COLLATE NOCASE, id", developerId);

/** Sum of a developer's invoice amounts per status. */
export async function invoiceTotals(developerId: number): Promise<Record<InvoiceStatus, number>> {
  const totals = { draft: 0, sent: 0, paid: 0 };
  const rows = await all<{ status: InvoiceStatus; cents: number }>(
    "SELECT i.status, SUM(i.amount_cents) AS cents FROM invoices i JOIN projects p ON p.id = i.project_id WHERE p.developer_id = ? GROUP BY i.status",
    developerId,
  );
  for (const r of rows) totals[r.status] = r.cents;
  return totals;
}

/** A developer's clients, for a "pick a client" dropdown (no per-client counts). */
export const clientOptions = async (developerId: number) =>
  all<Pick<User, "id" | "name" | "company" | "email">>(
    `SELECT u.id, u.name, u.company, u.email FROM developer_clients dc JOIN users u ON u.id = dc.client_id
      WHERE dc.developer_id = ? ORDER BY COALESCE(u.company, u.name) COLLATE NOCASE`,
    developerId,
  );

/** Is this account one of this developer's clients? */
export async function isClientOf(clientId: number, developerId: number) {
  return Boolean(await get("SELECT 1 AS ok FROM developer_clients WHERE developer_id = ? AND client_id = ?", developerId, clientId));
}
