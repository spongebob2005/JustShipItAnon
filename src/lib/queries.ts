import { notFound } from "next/navigation";
import { all, get, run } from "./db";
import type { Activity, Deliverable, Invoice, Lead, Message, Milestone, Project, ProjectRow, User } from "./types";

const PROJECT_ROW = `
  SELECT p.*,
         u.name AS client_name, u.company AS client_company, u.email AS client_email,
         (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id) AS milestones_total,
         (SELECT COUNT(*) FROM milestones m WHERE m.project_id = p.id AND m.done = 1) AS milestones_done,
         (SELECT COUNT(*) FROM deliverables d WHERE d.project_id = p.id AND d.status = 'in_review') AS awaiting_review
    FROM projects p JOIN users u ON u.id = p.client_id`;

export function listProjects(user: User): ProjectRow[] {
  return user.role === "admin"
    ? all<ProjectRow>(`${PROJECT_ROW} ORDER BY p.updated_at DESC`)
    : all<ProjectRow>(`${PROJECT_ROW} WHERE p.client_id = ? ORDER BY p.updated_at DESC`, user.id);
}

/** Returns the project only if this user may see it; 404s otherwise so ids can't be probed. */
export function projectFor(user: User, id: number): ProjectRow {
  if (!Number.isInteger(id)) notFound();
  const p = get<ProjectRow>(`${PROJECT_ROW} WHERE p.id = ?`, id);
  if (!p || (user.role === "client" && p.client_id !== user.id)) notFound();
  return p;
}

export function canAccessProject(user: User, projectId: number) {
  const p = get<Project>("SELECT * FROM projects WHERE id = ?", projectId);
  return !!p && (user.role === "admin" || p.client_id === user.id);
}

export const milestonesOf = (projectId: number) =>
  all<Milestone>("SELECT * FROM milestones WHERE project_id = ? ORDER BY position, id", projectId);

export const deliverablesOf = (projectId: number) =>
  all<Deliverable>("SELECT * FROM deliverables WHERE project_id = ? ORDER BY created_at DESC, id DESC", projectId);

export const messagesOf = (projectId: number) =>
  all<Message>(
    `SELECT m.*, u.name AS author_name, u.role AS author_role
       FROM messages m JOIN users u ON u.id = m.user_id
      WHERE m.project_id = ? ORDER BY m.created_at ASC, m.id ASC`,
    projectId,
  );

export const invoicesOf = (projectId: number) =>
  all<Invoice>("SELECT * FROM invoices WHERE project_id = ? ORDER BY created_at DESC, id DESC", projectId);

export const activityOf = (projectId: number, limit = 30) =>
  all<Activity>(
    `SELECT a.*, u.name AS actor_name FROM activity a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.project_id = ? ORDER BY a.created_at DESC, a.id DESC LIMIT ?`,
    projectId,
    limit,
  );

export function recentActivity(user: User, limit = 12) {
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

export function invoicesFor(user: User): InvoiceRow[] {
  const base = `SELECT i.*, p.name AS project_name, p.client_id, u.name AS client_name, u.company AS client_company, u.email AS client_email
                  FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id`;
  return user.role === "admin"
    ? all<InvoiceRow>(`${base} ORDER BY i.created_at DESC`)
    : all<InvoiceRow>(`${base} WHERE p.client_id = ? AND i.status != 'draft' ORDER BY i.created_at DESC`, user.id);
}

export function invoiceFor(user: User, id: number): InvoiceRow {
  if (!Number.isInteger(id)) notFound();
  const inv = get<InvoiceRow>(
    `SELECT i.*, p.name AS project_name, p.client_id, u.name AS client_name, u.company AS client_company, u.email AS client_email
       FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id WHERE i.id = ?`,
    id,
  );
  if (!inv) notFound();
  if (user.role === "client" && (inv.client_id !== user.id || inv.status === "draft")) notFound();
  return inv;
}

export const listClients = () =>
  all<User & { project_count: number }>(
    `SELECT u.id, u.email, u.name, u.company, u.role, u.created_at,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = u.id) AS project_count
       FROM users u WHERE u.role = 'client' ORDER BY u.created_at DESC`,
  );

export const listLeads = () => all<Lead>("SELECT * FROM leads ORDER BY created_at DESC");

export function adminStats() {
  const n = (sql: string) => (get<{ n: number }>(sql)?.n ?? 0);
  return {
    active: n("SELECT COUNT(*) AS n FROM projects WHERE status IN ('intake','building','review')"),
    awaitingReview: n("SELECT COUNT(*) AS n FROM deliverables WHERE status = 'in_review'"),
    changesRequested: n(
      `SELECT COUNT(*) AS n FROM deliverables d WHERE d.status = 'changes_requested'
         AND NOT EXISTS (SELECT 1 FROM deliverables d2 WHERE d2.project_id = d.project_id AND d2.title = d.title AND d2.version > d.version)`,
    ),
    outstandingCents: n("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM invoices WHERE status = 'sent'"),
    paidCents: n("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM invoices WHERE status = 'paid'"),
    newLeads: n("SELECT COUNT(*) AS n FROM leads WHERE status = 'new'"),
  };
}

export function logActivity(projectId: number, userId: number | null, message: string) {
  const now = Date.now();
  run("INSERT INTO activity (project_id, user_id, message, created_at) VALUES (?, ?, ?, ?)", projectId, userId, message, now);
  run("UPDATE projects SET updated_at = ? WHERE id = ?", now, projectId);
}
