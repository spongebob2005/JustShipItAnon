"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generatePassword, requireUser } from "@/lib/auth";
import { get, run, tx } from "@/lib/db";
import { leadCode } from "@/lib/format";
import { hashPassword } from "@/lib/password";
import { notifyNewLead } from "@/lib/notify";
import { clientIp, hitAll, type Limit, longestWait, waitMessage } from "@/lib/rate-limit";
import { LEAD_STATUSES, type FormState, type Lead } from "@/lib/types";

const Brief = z.object({
  name: z.string().trim().min(2, "Tell us your name.").max(120),
  email: z.string().trim().email("That email doesn't look right.").max(200),
  company: z.string().trim().max(160).optional(),
  project_type: z.string().trim().max(80).optional(),
  budget: z.string().trim().max(80).optional(),
  timeline: z.string().trim().max(80).optional(),
  details: z.string().trim().min(20, "Give us at least a couple of sentences about the project.").max(5000),
});

const BRIEF_FIELDS = new Set(Object.keys(Brief.shape));
// Each brief emails the studio, and sends a confirmation to whatever address was typed in.
const HOUR = 60 * 60_000;
const BRIEFS_PER_IP: Limit = { limit: 5, windowMs: HOUR };
// Can't be spoofed: stops the form being used to fill one stranger's inbox with confirmations.
const BRIEFS_PER_EMAIL: Limit = { limit: 2, windowMs: HOUR };
// Only when the visitor's IP is unknown (no trusted proxy): a ceiling for the whole form.
const BRIEFS_IF_NO_IP: Limit = { limit: 30, windowMs: HOUR };

/** Public: the "Start a project" brief form. */
export async function submitBrief(_: FormState, formData: FormData): Promise<FormState> {
  // Honeypot: real people never fill the hidden "website" field.
  if (String(formData.get("website") ?? "")) return { ok: true, message: leadCode(0) };

  const raw = Object.fromEntries([...formData].filter(([k]) => BRIEF_FIELDS.has(k)).map(([k, v]) => [k, String(v).slice(0, 5000)]));
  const parsed = Brief.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields: raw };
  const d = parsed.data;

  const ip = await clientIp();
  const limits: [string | null, Limit][] = [
    [`brief:email:${d.email.toLowerCase()}`, BRIEFS_PER_EMAIL],
    ip ? [`brief:ip:${ip}`, BRIEFS_PER_IP] : ["brief:all", BRIEFS_IF_NO_IP],
  ];
  const wait = await longestWait(limits);
  if (wait) return { error: waitMessage(wait), fields: raw };
  await hitAll(limits);

  const { id } = await run(
    "INSERT INTO leads (name, email, company, project_type, budget, timeline, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    d.name, d.email, d.company || null, d.project_type || null, d.budget || null, d.timeline || null, d.details, Date.now(),
  );
  revalidatePath("/admin/leads");
  await notifyNewLead(id);
  return { ok: true, message: leadCode(id) };
}

export async function setLeadStatus(formData: FormData) {
  await requireUser("admin");
  const id = Number(formData.get("id"));
  const status = z.enum(LEAD_STATUSES).parse(formData.get("status"));
  await run("UPDATE leads SET status = ? WHERE id = ?", status, id);
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
}

/** Turn a lead into a client account; returns a one-time password to hand over. */
export async function convertLead(_: FormState, formData: FormData): Promise<FormState> {
  await requireUser("admin");
  const lead = await get<Lead>("SELECT * FROM leads WHERE id = ?", Number(formData.get("id")));
  if (!lead) return { error: "Lead not found." };
  if (lead.converted_user_id) return { error: "This lead already has a client account." };
  if (await get("SELECT id FROM users WHERE email = ?", lead.email)) return { error: `An account for ${lead.email} already exists.` };

  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  await tx(async () => {
    const { id } = await run(
      "INSERT INTO users (email, name, company, password_hash, role, created_at, must_change_password) VALUES (?, ?, ?, ?, 'client', ?, 1)",
      lead.email, lead.name, lead.company, passwordHash, Date.now(),
    );
    await run("UPDATE leads SET status = 'won', converted_user_id = ? WHERE id = ?", id, lead.id);
  });
  revalidatePath("/admin/leads");
  revalidatePath("/admin/clients");
  return { ok: true, message: `Client account created for ${lead.email}.`, secret: password };
}
