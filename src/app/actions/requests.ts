"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUser, requireUser } from "@/lib/auth";
import { publicProfile } from "@/lib/profiles";
import { clientIp, consume, type Limit, waitMessage } from "@/lib/rate-limit";
import { accept, currentDraft, decline, discardDrafts, DRAFT_COOKIE, saveDraft, sendRequest, withdraw } from "@/lib/requests";
import type { FormState } from "@/lib/types";

const HOUR = 60 * 60_000;
// Anyone can write a brief without an account, so how many one address can store is capped.
const BRIEFS_PER_IP: Limit = { limit: 10, windowMs: HOUR };
const BRIEFS_IF_NO_IP: Limit = { limit: 100, windowMs: HOUR };

const realDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const BriefInput = z.object({
  name: z.string().trim().min(2, "Give your project a name.").max(160, "The project name is too long (160 characters at most)."),
  details: z.string().trim().min(20, "Say a little more about what you need (20 characters or more).").max(4000, "The description is too long (4,000 characters at most)."),
  budget: z
    .string()
    .transform((v) => v.replace(/[\s,$€£₹]/g, ""))
    .refine((v) => /^\d{0,9}$/.test(v), "Write the budget as a whole number, like 2000.")
    .transform((v) => Number(v) * 100),
  due_date: z.string().trim().refine((v) => v === "" || realDate(v), "Pick a real date."),
});

/** The form on /d/<handle>/request. Works signed out: the brief waits in this browser while they join or sign in. */
export async function saveBrief(_: FormState, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(["name", "details", "budget", "due_date"].map((k) => [k, String(formData.get(k) ?? "")]));
  const fields = { name: raw.name.slice(0, 200), details: raw.details.slice(0, 5000), budget: raw.budget.slice(0, 20), due_date: raw.due_date.slice(0, 10) };
  const parsed = BriefInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const found = await publicProfile(String(formData.get("handle") ?? ""));
  if (!found || "movedTo" in found || !found.profile.taking) return { error: "This developer isn't taking requests right now.", fields };
  const ip = await clientIp();
  const wait = await consume([ip ? [`brief:ip:${ip}`, BRIEFS_PER_IP] : ["brief:all", BRIEFS_IF_NO_IP]]);
  if (wait) return { error: waitMessage(wait), fields };
  const d = parsed.data;
  await saveDraft(found.profile.user_id, (await getUser())?.id ?? null, { name: d.name, details: d.details, budget_cents: d.budget, due_date: d.due_date || null });
  redirect("/request");
}

/** The Send button on /request. */
export async function sendDraft(): Promise<FormState> {
  const user = await requireUser("portal");
  const draft = await currentDraft(user.id);
  if (!draft) return { error: "There's nothing to send: this request was already sent, or it's more than a day old." };
  const result = await sendRequest(user, draft);
  if ("error" in result) return { error: result.error };
  (await cookies()).delete(DRAFT_COOKIE);
  redirect("/portal?request=sent");
}

/** The Discard button beside an unsent brief. */
export async function discardDraft(): Promise<void> {
  const user = await getUser();
  await discardDrafts(user?.id);
  redirect(user ? "/portal" : "/");
}

/** Portal → Your requests → Withdraw. */
export async function withdrawRequest(formData: FormData): Promise<void> {
  const user = await requireUser("portal");
  await withdraw(Number(formData.get("id")), user.id);
  revalidatePath("/portal", "layout");
}

/** Studio → Requests → Accept. */
export async function acceptRequest(_: FormState, formData: FormData): Promise<FormState> {
  const dev = await requireUser("studio");
  const result = await accept(Number(formData.get("id")), dev.id);
  revalidatePath("/studio", "layout");
  if ("error" in result) return result;
  redirect(`/studio/projects/${result.projectId}`);
}

/** Studio → Requests → Decline, with an optional note the client is emailed. */
export async function declineRequest(_: FormState, formData: FormData): Promise<FormState> {
  const dev = await requireUser("studio");
  const note = String(formData.get("note") ?? "").trim();
  if (note.length > 500) return { error: "The note is too long (500 characters at most)." };
  const result = await decline(Number(formData.get("id")), dev.id, note);
  revalidatePath("/studio", "layout");
  return "error" in result ? result : { ok: true, message: "Declined. We've let them know." };
}
