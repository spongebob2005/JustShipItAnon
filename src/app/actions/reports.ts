"use server";

import { z } from "zod";
import { getUser, requireUser } from "@/lib/auth";
import { get } from "@/lib/db";
import { publicProfile } from "@/lib/profiles";
import { clientIp, consume, type Limit, waitMessage } from "@/lib/rate-limit";
import { fileReport, PAGE_REASONS, REQUEST_REASONS } from "@/lib/reports";
import type { FormState } from "@/lib/types";

const HOUR = 60 * 60_000;
const REPORTS_PER_IP: Limit = { limit: 5, windowMs: HOUR };
const REPORTS_IF_NO_IP: Limit = { limit: 100, windowMs: HOUR };
const REPORTS_PER_DEVELOPER: Limit = { limit: 20, windowMs: 24 * HOUR };

const THANKS = "Thanks, we'll look at it.";
const tooLong = "The details are too long (2,000 characters at most).";
const PageReport = z.object({
  reason: z.string().refine((v) => Object.hasOwn(PAGE_REASONS, v), "Pick what's wrong."),
  details: z.string().trim().min(10, "Say what's wrong (10 characters or more).").max(2000, tooLong),
  email: z.string().trim().max(200).pipe(z.email("Enter your email address.")),
});

/** The form on /d/<handle>/report. No account needed. */
export async function reportPage(_: FormState, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(["reason", "details", "email"].map((k) => [k, String(formData.get(k) ?? "")]));
  const fields = { reason: raw.reason.slice(0, 40), details: raw.details.slice(0, 2500), email: raw.email.slice(0, 200) };
  const parsed = PageReport.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const found = await publicProfile(String(formData.get("handle") ?? ""));
  if (!found || "movedTo" in found) return { error: "That page isn't there any more.", fields };
  const ip = await clientIp();
  const wait = await consume([ip ? [`report:ip:${ip}`, REPORTS_PER_IP] : ["report:all", REPORTS_IF_NO_IP]]);
  if (wait) return { error: waitMessage(wait), fields };
  const { user_id: userId, name, handle, headline, about, skills, from_cents, links } = found.profile;
  await fileReport({
    ...parsed.data, userId, requestId: null, reporterId: (await getUser())?.id ?? null,
    copy: { name, handle, headline, about, skills, from_cents, links },
  });
  return { ok: true, message: THANKS };
}

/** Studio → Requests → Report. Doesn't answer the request. */
export async function reportRequest(_: FormState, formData: FormData): Promise<FormState> {
  const dev = await requireUser("studio");
  const reason = String(formData.get("reason") ?? "");
  const details = String(formData.get("details") ?? "").trim();
  if (!Object.hasOwn(REQUEST_REASONS, reason)) return { error: "Pick what's wrong." };
  if (details.length > 2000) return { error: tooLong };
  const id = Number(formData.get("id"));
  const request = Number.isInteger(id)
    ? await get<{ client_id: number; name: string; details: string; budget_cents: number; due_date: string | null }>(
        "SELECT client_id, name, details, budget_cents, due_date FROM project_requests WHERE id = ? AND developer_id = ?", id, dev.id)
    : undefined;
  if (!request) return { error: "That request isn't there any more." };
  const wait = await consume([[`report:user:${dev.id}`, REPORTS_PER_DEVELOPER]]);
  if (wait) return { error: waitMessage(wait) };
  const { client_id: userId, ...copy } = request;
  await fileReport({ userId, requestId: id, reason, details, email: dev.email, reporterId: dev.id, copy });
  return { ok: true, message: THANKS };
}
