"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { get, run, tx } from "@/lib/db";
import { canAccessProject, isClientOf, logActivity, ownedProject, ownedProjectOf } from "@/lib/queries";
import { INVOICE_STATUSES, PROJECT_STATUSES, type Deliverable, type FormState, type Invoice, type Milestone, type Project } from "@/lib/types";
import { paymentLocked, projectStatus } from "@/lib/format";
import { canActivate, isActive } from "@/lib/plans";
import { consume, type Limit } from "@/lib/rate-limit";
import { notifyDeliverableReviewed, notifyDeliverableShipped, notifyInvoicePaid, notifyInvoiceSent, notifyMessage } from "@/lib/notify";

const optDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

const toCents = (v: unknown) => Math.round(Number(String(v ?? "0").replace(/[^0-9.]/g, "") || 0) * 100);

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === "" || /^https?:\/\//i.test(v), "Links must start with http:// or https://");

function refresh(projectId: number) {
  revalidatePath(`/studio/projects/${projectId}`);
  revalidatePath(`/portal/projects/${projectId}`);
  revalidatePath("/studio");
  revalidatePath("/portal");
}

/*
 * Every developer action below starts with requireUser("studio") and then ownedProject /
 * ownedProjectOf, which answer "not found" unless the signed-in developer runs that project, whether
 * the form names the project or one of its milestones, deliverables or invoices.
 */

/* ---------------- projects ---------------- */

const ProjectInput = z.object({
  name: z.string().trim().min(2).max(160),
  summary: z.string().trim().max(4000).optional(),
  client_id: z.coerce.number().int().positive(),
  status: z.enum(PROJECT_STATUSES).default("intake"),
  start_date: optDate,
  due_date: optDate,
});

export async function createProject(formData: FormData) {
  const dev = await requireUser("studio");
  const d = ProjectInput.parse(Object.fromEntries(formData));
  // Only for one of this developer's own clients (people who accepted their invite).
  if (!(await isClientOf(d.client_id, dev.id))) throw new Error("Pick one of your clients.");
  const now = Date.now();
  // Optional starter milestones, one per line.
  const lines = String(formData.get("milestones") ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 30);

  const id = await tx(async () => {
    // Inside the transaction, so several creates at once can't all see a free slot.
    if (isActive(d.status) && !(await canActivate(dev.id))) return null;
    // The id is the JSI- number: one past the highest ever used, deleted projects included, so a
    // number (and any old email linking to it) never points at a different project.
    const { id } = await run(
      `INSERT INTO projects (id, name, summary, client_id, developer_id, status, budget_cents, start_date, due_date, created_at, updated_at)
       VALUES (MAX((SELECT COALESCE(MAX(id), 0) FROM projects), (SELECT COALESCE(MAX(last_id), 0) FROM id_high_water WHERE name = 'projects')) + 1,
               ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      d.name, d.summary || null, d.client_id, dev.id, d.status, toCents(formData.get("budget")), d.start_date ?? null, d.due_date ?? null, now, now,
    );
    for (const [i, title] of lines.entries()) {
      await run("INSERT INTO milestones (project_id, title, position, created_at) VALUES (?, ?, ?, ?)", id, title.slice(0, 200), i, now);
    }
    await logActivity(id, dev.id, "Project created");
    return id;
  });
  // The page only offers "on hold" and "shipped" at the limit, so this is a second tab or a hand-made request.
  if (id === null) redirect(`/studio/projects/new?limit=1&client=${d.client_id}`);
  revalidatePath("/studio");
  redirect(`/studio/projects/${id}`);
}

export async function updateProject(formData: FormData) {
  const dev = await requireUser("studio");
  const before = await ownedProject(dev, Number(formData.get("id")));
  const id = before.id;
  const d = ProjectInput.parse(Object.fromEntries(formData));
  if (d.client_id !== before.client_id && !(await isClientOf(d.client_id, dev.id))) throw new Error("Pick one of your clients.");
  const saved = await tx(async () => {
    const current = await get<{ status: Project["status"] }>("SELECT status FROM projects WHERE id = ?", id);
    if (isActive(d.status) && !(current && isActive(current.status)) && !(await canActivate(dev.id))) return false;
    await run(
      "UPDATE projects SET name = ?, summary = ?, client_id = ?, status = ?, budget_cents = ?, start_date = ?, due_date = ?, updated_at = ? WHERE id = ?",
      d.name, d.summary || null, d.client_id, d.status, toCents(formData.get("budget")), d.start_date ?? null, d.due_date ?? null, Date.now(), id,
    );
    return true;
  });
  if (!saved) redirect(`/studio/projects/${id}?tab=settings`);
  await logActivity(id, dev.id, before.status !== d.status ? `Status changed to ${projectStatus[d.status].label}` : "Project details updated");
  refresh(id);
}

export async function deleteProject(formData: FormData) {
  const dev = await requireUser("studio");
  const p = await ownedProject(dev, Number(formData.get("id")));
  // Milestones, deliverables, messages, invoices and activity go with it (ON DELETE CASCADE).
  await run("DELETE FROM projects WHERE id = ? AND developer_id = ?", p.id, dev.id);
  revalidatePath("/studio");
  redirect("/studio");
}

/* ---------------- milestones ---------------- */

export async function addMilestone(formData: FormData) {
  const dev = await requireUser("studio");
  const projectId = (await ownedProject(dev, Number(formData.get("project_id")))).id;
  const title = z.string().trim().min(1).max(200).parse(formData.get("title"));
  const due = optDate.parse(formData.get("due_date") ?? "");
  const pos = (await get<{ n: number }>("SELECT COALESCE(MAX(position), -1) + 1 AS n FROM milestones WHERE project_id = ?", projectId))?.n ?? 0;
  await run("INSERT INTO milestones (project_id, title, due_date, position, created_at) VALUES (?, ?, ?, ?, ?)", projectId, title, due ?? null, pos, Date.now());
  await logActivity(projectId, dev.id, `Added milestone "${title}"`);
  refresh(projectId);
}

export async function toggleMilestone(formData: FormData) {
  const dev = await requireUser("studio");
  const id = Number(formData.get("id"));
  await ownedProjectOf("milestone", id, dev);
  const m = await get<Milestone>("SELECT * FROM milestones WHERE id = ?", id);
  if (!m) return;
  const done = m.done ? 0 : 1;
  await run("UPDATE milestones SET done = ? WHERE id = ?", done, m.id);
  await logActivity(m.project_id, dev.id, done ? `Completed milestone "${m.title}"` : `Reopened milestone "${m.title}"`);
  refresh(m.project_id);
}

export async function deleteMilestone(formData: FormData) {
  const dev = await requireUser("studio");
  const id = Number(formData.get("id"));
  await ownedProjectOf("milestone", id, dev);
  const m = await get<Milestone>("SELECT * FROM milestones WHERE id = ?", id);
  if (!m) return;
  await run("DELETE FROM milestones WHERE id = ?", m.id);
  refresh(m.project_id);
}

/* ---------------- deliverables ---------------- */

export async function shipDeliverable(formData: FormData) {
  const dev = await requireUser("studio");
  const projectId = (await ownedProject(dev, Number(formData.get("project_id")))).id;
  const title = z.string().trim().min(1).max(200).parse(formData.get("title"));
  const url = httpUrl.parse(formData.get("url") ?? "");
  const notes = z.string().trim().max(4000).parse(formData.get("notes") ?? "");

  // Worked out inside the transaction, so two quick ships of one title can't both become the same version.
  const version = await tx(async () => {
    const version =
      ((await get<{ v: number }>("SELECT COALESCE(MAX(version), 0) AS v FROM deliverables WHERE project_id = ? AND title = ?", projectId, title))?.v ?? 0) + 1;
    await run(
      "INSERT INTO deliverables (project_id, title, notes, url, version, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      projectId, title, notes || null, url || null, version, Date.now(),
    );
    await run("UPDATE projects SET status = 'review' WHERE id = ? AND status IN ('intake', 'building')", projectId);
    await logActivity(projectId, dev.id, `Shipped ${title} v${version}`);
    return version;
  });
  refresh(projectId);
  await notifyDeliverableShipped(projectId, title, version, notes);
}

/** The client approves or asks for changes (or the developer records it on their behalf). */
export async function reviewDeliverable(formData: FormData) {
  const user = await requireUser();
  const d = await get<Deliverable>("SELECT * FROM deliverables WHERE id = ?", Number(formData.get("id")));
  const project = d && (await get<Project>("SELECT * FROM projects WHERE id = ?", d.project_id));
  if (!d || !project || !(await canAccessProject(user, d.project_id))) throw new Error("Not found");
  if (d.status !== "in_review") return;

  const decision = z.enum(["approved", "changes_requested"]).parse(formData.get("decision"));
  const note = z.string().trim().max(4000).parse(formData.get("note") ?? "");
  if (decision === "changes_requested" && !note) throw new Error("Tell the team what to change.");

  const reviewed = await tx(async () => {
    // Only from in_review: two reviews racing (or a double submit) can't both count.
    const { changes } = await run(
      "UPDATE deliverables SET status = ?, review_note = ?, reviewed_at = ? WHERE id = ? AND status = 'in_review'",
      decision, note || null, Date.now(), d.id,
    );
    if (!changes) return false;
    if (decision === "changes_requested") {
      await run("UPDATE projects SET status = 'building' WHERE id = ? AND status = 'review'", d.project_id);
    } else {
      const pending = (await get<{ n: number }>("SELECT COUNT(*) AS n FROM deliverables WHERE project_id = ? AND status = 'in_review'", d.project_id))?.n ?? 0;
      if (pending === 0) await run("UPDATE projects SET status = 'building' WHERE id = ? AND status = 'review'", d.project_id);
    }
    await logActivity(
      d.project_id,
      user.id,
      decision === "approved" ? `Approved ${d.title} v${d.version}` : `Requested changes on ${d.title} v${d.version}`,
    );
    if (note) {
      await run(
        "INSERT INTO messages (project_id, user_id, body, created_at) VALUES (?, ?, ?, ?)",
        d.project_id, user.id, `Re: ${d.title} v${d.version}: ${note}`, Date.now(),
      );
    }
    return true;
  });
  if (!reviewed) return;
  refresh(d.project_id);
  if (user.id === project.client_id) await notifyDeliverableReviewed(d.project_id, d.title, d.version, decision, note, user.name);
}

export async function deleteDeliverable(formData: FormData) {
  const dev = await requireUser("studio");
  const id = Number(formData.get("id"));
  await ownedProjectOf("deliverable", id, dev);
  const d = await get<Deliverable>("SELECT * FROM deliverables WHERE id = ?", id);
  if (!d) return;
  await run("DELETE FROM deliverables WHERE id = ?", d.id);
  refresh(d.project_id);
}

/* ---------------- messages ---------------- */

// Far above what a person types, but stops a script filling the thread (and the database).
const MESSAGES_PER_USER: Limit = { limit: 40, windowMs: 10 * 60_000 };
// Each message emails the other side; past this, messages still post but no more emails go out
// until the window passes, so a burst can't flood anyone's inbox.
const MESSAGE_EMAILS_PER_THREAD: Limit = { limit: 6, windowMs: 10 * 60_000 };

// Problems a real person can hit come back as a note above the box (with their text kept),
// not as a thrown error, which production shows as the generic "Something broke" page.
export async function postMessage(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const projectId = Number(formData.get("project_id"));
  const project = Number.isInteger(projectId) ? await get<Project>("SELECT * FROM projects WHERE id = ?", projectId) : undefined;
  if (!project || !(await canAccessProject(user, projectId))) throw new Error("Not found");
  const raw = String(formData.get("body") ?? "");
  const fields = { body: raw.slice(0, 5000) };
  const body = raw.trim();
  if (!body) return { error: "Write a message first.", fields };
  if (body.length > 5000) return { error: "That message is over 5,000 characters. Split it into two.", fields };

  const postKey = `msg:user:${user.id}`;
  if (await consume([[postKey, MESSAGES_PER_USER]])) return { error: "You're sending messages too quickly. Wait a few minutes and try again.", fields };

  await run("INSERT INTO messages (project_id, user_id, body, created_at) VALUES (?, ?, ?, ?)", projectId, user.id, body, Date.now());
  await run("UPDATE projects SET updated_at = ? WHERE id = ?", Date.now(), projectId);
  refresh(projectId);

  const emailKey = `msg:email:${projectId}:${user.id}`;
  if (await consume([[emailKey, MESSAGE_EMAILS_PER_THREAD]])) return { ok: true };
  await notifyMessage(projectId, user.id === project.developer_id, user.name, body);
  return { ok: true };
}

/* ---------------- invoices ---------------- */

export async function createInvoice(formData: FormData) {
  const dev = await requireUser("studio");
  const projectId = (await ownedProject(dev, Number(formData.get("project_id")))).id;
  const title = z.string().trim().min(1).max(200).parse(formData.get("title"));
  const amount = toCents(formData.get("amount"));
  if (amount <= 0) throw new Error("Amount must be more than zero.");
  const due = optDate.parse(formData.get("due_date") ?? "");
  const status = formData.get("send") === "on" ? "sent" : "draft";
  const { id } = await run(
    "INSERT INTO invoices (project_id, title, amount_cents, status, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    projectId, title, amount, status, due ?? null, Date.now(),
  );
  await logActivity(projectId, dev.id, status === "sent" ? `Invoice sent: ${title}` : `Invoice drafted: ${title}`);
  refresh(projectId);
  revalidatePath("/studio/invoices");
  if (status === "sent") await notifyInvoiceSent(id);
}

export async function setInvoiceStatus(formData: FormData) {
  const dev = await requireUser("studio");
  const id = Number(formData.get("id"));
  await ownedProjectOf("invoice", id, dev);
  const inv = await get<Invoice>("SELECT * FROM invoices WHERE id = ?", id);
  if (!inv || paymentLocked(inv)) return;
  const status = z.enum(INVOICE_STATUSES).parse(formData.get("status"));
  if (status === inv.status) return;
  await run(
    "UPDATE invoices SET status = ?, paid_at = ?, paid_via = ? WHERE id = ?",
    status, status === "paid" ? Date.now() : null, status === "paid" ? "manual" : null, inv.id,
  );
  const verb = { draft: "moved back to draft", sent: "sent", paid: "marked paid" }[status];
  await logActivity(inv.project_id, dev.id, `Invoice ${verb}: ${inv.title}`);
  refresh(inv.project_id);
  revalidatePath("/studio/invoices");
  revalidatePath("/portal/invoices");
  revalidatePath(`/invoices/${inv.id}`);
  // Email the client when a draft goes out, and a receipt when the developer records a payment.
  if (status === "sent" && inv.status === "draft") await notifyInvoiceSent(inv.id);
  if (status === "paid") await notifyInvoicePaid(inv.id, "manual");
}

export async function deleteInvoice(formData: FormData) {
  const dev = await requireUser("studio");
  const id = Number(formData.get("id"));
  await ownedProjectOf("invoice", id, dev);
  const inv = await get<Invoice>("SELECT * FROM invoices WHERE id = ?", id);
  if (!inv || paymentLocked(inv)) return;
  await run("DELETE FROM invoices WHERE id = ?", inv.id);
  await logActivity(inv.project_id, dev.id, `Invoice deleted: ${inv.title}`);
  refresh(inv.project_id);
  revalidatePath("/studio/invoices");
}
