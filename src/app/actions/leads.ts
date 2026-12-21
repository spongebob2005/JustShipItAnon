"use server";

import { z } from "zod";
import { run } from "@/lib/db";
import { leadCode } from "@/lib/format";
import { notifyNewLead } from "@/lib/notify";
import { clientIp, consume, type Limit, waitMessage } from "@/lib/rate-limit";
import type { FormState } from "@/lib/types";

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
  const wait = await consume(limits);
  if (wait) return { error: waitMessage(wait), fields: raw };

  const { id } = await run(
    "INSERT INTO leads (name, email, company, project_type, budget, timeline, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    d.name, d.email, d.company || null, d.project_type || null, d.budget || null, d.timeline || null, d.details, Date.now(),
  );
  await notifyNewLead(id);
  return { ok: true, message: leadCode(id) };
}
