import { run } from "./db";
import { canActivate, isActive } from "./plans";
import { logActivity } from "./queries";
import type { ProjectStatus } from "./types";

/**
 * Creates a project and its starter milestones, and returns its id, or null when the developer's plan has
 * no room for another active one. Call it inside tx(), so several at once can't all see a free slot.
 * The caller has checked that the client is one of this developer's.
 */
export async function insertProject(p: {
  developerId: number;
  clientId: number;
  name: string;
  summary: string | null;
  status: ProjectStatus;
  budgetCents: number;
  startDate: string | null;
  dueDate: string | null;
  milestones: string[];
}): Promise<number | null> {
  if (isActive(p.status) && !(await canActivate(p.developerId))) return null;
  const now = Date.now();
  // The id is the JSI- number: one past the highest ever used, deleted projects included, so a
  // number (and any old email linking to it) never points at a different project.
  const { id } = await run(
    `INSERT INTO projects (id, name, summary, client_id, developer_id, status, budget_cents, start_date, due_date, created_at, updated_at)
     VALUES (MAX((SELECT COALESCE(MAX(id), 0) FROM projects), (SELECT COALESCE(MAX(last_id), 0) FROM id_high_water WHERE name = 'projects')) + 1,
             ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    p.name, p.summary, p.clientId, p.developerId, p.status, p.budgetCents, p.startDate, p.dueDate, now, now,
  );
  for (const [i, title] of p.milestones.entries()) {
    await run("INSERT INTO milestones (project_id, title, position, created_at) VALUES (?, ?, ?, ?)", id, title.slice(0, 200), i, now);
  }
  await logActivity(id, p.developerId, "Project created");
  return id;
}
