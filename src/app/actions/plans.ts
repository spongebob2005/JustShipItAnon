"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseAccent } from "@/lib/accent";
import { requireUser } from "@/lib/auth";
import { appUrl, plansEnabled, proProducts } from "@/lib/config";
import { get, run } from "@/lib/db";
import { offerFor } from "@/lib/offer";
import { dodo } from "@/lib/payments";
import { hasPro, planOf } from "@/lib/plans";
import { milestonesOf, ownedProject } from "@/lib/queries";
import { consume, type Limit, waitMessage } from "@/lib/rate-limit";
import { accountMetadata, subscriptionOf } from "@/lib/subscriptions";
import type { FormState } from "@/lib/types";

const CHECKOUTS_PER_USER: Limit = { limit: 10, windowMs: 60 * 60_000 };
const DODO_DOWN: FormState = { error: "The payment page didn't open. Try again in a minute." };
const OFFER_REFUSED: FormState = { error: "The Christmas discount couldn't be applied, so we didn't open the payment page. Try again later, or email us." };
const NEEDS_PRO: FormState = { error: "This is part of Pro. You can upgrade under Account → Plan." };
const TEMPLATES_PER_DEVELOPER = 50;

/** Account → Plan → Upgrade: opens Dodo's checkout page for the Pro subscription. */
export async function startProCheckout(): Promise<FormState> {
  const user = await requireUser("studio");
  if (!plansEnabled()) return { error: "Pro isn't available yet." };
  if ((await planOf(user.id)).pro) return { error: "You're already on Pro." };
  const wait = await consume([[`pro:checkout:${user.id}`, CHECKOUTS_PER_USER]]);
  if (wait) return { error: waitMessage(wait) };
  const last = await subscriptionOf(user.id);
  const offer = await offerFor(user.id);
  const back = `${await appUrl()}/account`;
  let url: string | null | undefined;
  try {
    const session = await dodo().checkoutSessions.create({
      product_cart: [{ product_id: proProducts()[0], quantity: 1 }],
      customer: last ? { customer_id: last.customer_id } : { email: user.email, name: user.name },
      // Which account gets Pro. Read back from Dodo (syncSubscription), never from the browser.
      metadata: accountMetadata(user.id),
      ...(offer && { discount_codes: [offer.code] }),
      feature_flags: { allow_discount_code: false },
      return_url: `${back}?plan=done`,
      cancel_url: `${back}#plan`,
    });
    url = session.checkout_url;
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.error("[plans] checkout failed:", why);
    // Never fall back to the full price after showing the lower one.
    if (offer && /discount/i.test(why)) return OFFER_REFUSED;
  }
  if (!url) return DODO_DOWN;
  redirect(url);
}

/** Account → Plan → Manage: Dodo's own page for changing the card, seeing receipts or cancelling. */
export async function openBillingPortal(): Promise<FormState> {
  const user = await requireUser("studio");
  const sub = plansEnabled() ? await subscriptionOf(user.id) : undefined;
  if (!sub) return { error: "There's no subscription on this account." };
  const wait = await consume([[`pro:portal:${user.id}`, CHECKOUTS_PER_USER]]);
  if (wait) return { error: waitMessage(wait) };
  let url: string | undefined;
  try {
    url = (await dodo().customers.customerPortal.create(sub.customer_id, { return_url: `${await appUrl()}/account` })).link;
  } catch (e) {
    console.error("[plans] billing page failed:", e instanceof Error ? e.message : e);
  }
  if (!url) return DODO_DOWN;
  redirect(url);
}

/** Account → Plan → invoice colour and reminders. */
export async function updateProSettings(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser("studio");
  if (!(await hasPro(user.id))) return NEEDS_PRO;
  const own = formData.get("use_accent") === "on";
  const accent = own ? parseAccent(formData.get("accent_color")) : null;
  if (own && !accent) return { error: "Pick a colour, or untick “Use my own colour”." };
  await run("UPDATE users SET accent_color = ?, invoice_reminders = ? WHERE id = ?", accent, formData.get("reminders") === "on" ? 1 : 0, user.id);
  revalidatePath("/account");
  return { ok: true, message: "Saved." };
}

/** Project → Settings → Save as template. */
export async function saveTemplate(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser("studio");
  const project = await ownedProject(user, Number(formData.get("project_id")));
  if (!(await hasPro(user.id))) return NEEDS_PRO;
  const name = z.string().trim().min(1).max(120).safeParse(formData.get("name"));
  if (!name.success) return { error: "Give the template a name (120 characters at most)." };
  const count = (await get<{ n: number }>("SELECT COUNT(*) AS n FROM project_templates WHERE developer_id = ?", user.id))?.n ?? 0;
  if (count >= TEMPLATES_PER_DEVELOPER) return { error: `You have ${TEMPLATES_PER_DEVELOPER} templates. Delete one on the New project page first.` };
  const milestones = (await milestonesOf(project.id)).map((m) => m.title).join("\n");
  await run(
    "INSERT INTO project_templates (developer_id, name, summary, milestones, created_at) VALUES (?, ?, ?, ?, ?)",
    user.id, name.data, project.summary, milestones, Date.now(),
  );
  return { ok: true, message: "Saved. Pick it on the New project page." };
}

export async function deleteTemplate(formData: FormData) {
  const user = await requireUser("studio");
  const id = Number(formData.get("id"));
  if (Number.isInteger(id)) await run("DELETE FROM project_templates WHERE id = ? AND developer_id = ?", id, user.id);
  redirect("/studio/projects/new");
}
