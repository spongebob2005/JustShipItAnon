"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { handleError, MAX_LINKS, MAX_SKILLS, storeProfile } from "@/lib/profiles";
import { isHttpsUrl } from "@/lib/security";
import type { FormState } from "@/lib/types";

const text = (max: number, what: string) => z.string().trim().max(max, `${what} is too long (${max} characters at most).`);
const Input = z.object({
  headline: text(100, "The headline"),
  about: text(1500, "The about text"),
  skills: z
    .string()
    .transform((v) => [...new Set(v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean))])
    .pipe(z.array(text(30, "A skill")).max(MAX_SKILLS, `List ${MAX_SKILLS} skills at most.`)),
  from_price: z
    .string()
    .trim()
    .regex(/^\d{0,7}$/, "The starting price must be a whole number, like 800.")
    .transform((v) => (Number(v) ? Number(v) * 100 : null)),
});
const Link = z.object({
  title: text(80, "A link's title").min(1, "Give each link a title."),
  url: text(500, "A link").refine(isHttpsUrl, "Links must be full https:// addresses, like https://example.com."),
});

/** Studio → Profile. */
export async function saveProfile(_: FormState, formData: FormData): Promise<FormState> {
  const dev = await requireUser("studio");
  const fields: Record<string, string> = {};
  for (const [k, v] of formData) if (typeof v === "string" && !k.startsWith("$")) fields[k] = v.slice(0, 2000);
  const fail = (error: string): FormState => ({ error, fields });

  const parsed = Input.safeParse(Object.fromEntries(["headline", "about", "skills", "from_price"].map((k) => [k, String(formData.get(k) ?? "")])));
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const d = parsed.data;
  const handle = String(formData.get("handle") ?? "").trim().toLowerCase();
  const isPublic = formData.get("public") === "on";
  if (handle && handleError(handle)) return fail(handleError(handle)!);
  if (isPublic && !handle) return fail("Choose a handle before you make your profile public.");
  if (isPublic && !d.headline) return fail("Write a headline before you make your profile public.");

  const links: z.infer<typeof Link>[] = [];
  // One more than allowed is read, so an extra link is refused rather than dropped.
  for (let i = 0; i <= MAX_LINKS; i++) {
    const link = { title: String(formData.get(`link_title_${i}`) ?? ""), url: String(formData.get(`link_url_${i}`) ?? "") };
    if (!link.title.trim() && !link.url.trim()) continue;
    const ok = Link.safeParse(link);
    if (!ok.success) return fail(ok.error.issues[0].message);
    links.push(ok.data);
  }
  if (links.length > MAX_LINKS) return fail(`Add ${MAX_LINKS} links at most.`);

  const problem = await storeProfile(dev.id, {
    handle, headline: d.headline, about: d.about || null, skills: d.skills, from_cents: d.from_price, links,
    taking: formData.get("taking") === "on", public: isPublic,
  });
  if (problem) return fail(problem);
  revalidatePath("/studio/profile");
  return { ok: true, message: isPublic ? "Saved. Your profile is public." : "Saved. Only you can see it until you make it public." };
}
