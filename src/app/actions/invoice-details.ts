"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { run } from "@/lib/db";
import type { FormState } from "@/lib/types";

const optional = (max: number, what: string) => z.string().trim().max(max, `${what} is too long (${max} characters at most).`);

const Details = z.object({
  business_name: optional(160, "Business name"),
  contact_email: z.union([z.literal(""), z.string().trim().max(200, "Contact email is too long.").email("Enter a valid contact email.")]),
  invoice_address: optional(500, "Address"),
  tax_id: optional(60, "Tax ID"),
  payment_link: z.union([
    z.literal(""),
    z
      .string()
      .trim()
      .max(500, "Payment link is too long (500 characters at most).")
      .refine((v) => isHttpsUrl(v), "The payment link must be a full https:// address, like https://paypal.me/yourname."),
  ]),
  payment_note: optional(1000, "Payment instructions"),
});

/** Only plain https links: no javascript:, data: or http: links on a page clients trust with money. */
function isHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

const FIELDS = ["business_name", "contact_email", "invoice_address", "tax_id", "payment_link", "payment_note"] as const;

/** A developer's issuer and payment details, shown on every invoice they send. */
export async function updateInvoiceDetails(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser("studio");
  const fields = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "").trim()])) as Record<(typeof FIELDS)[number], string>;
  const parsed = Details.safeParse(fields);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const d = parsed.data;
  await run(
    `UPDATE users SET business_name = ?, contact_email = ?, invoice_address = ?, tax_id = ?, payment_link = ?, payment_note = ?
      WHERE id = ? AND is_developer = 1`,
    d.business_name || null,
    d.contact_email.toLowerCase() || null,
    d.invoice_address || null,
    d.tax_id || null,
    d.payment_link || null,
    d.payment_note || null,
    user.id,
  );
  revalidatePath("/account");
  return { ok: true, message: "Invoice details saved. They show on all your invoices, including ones already sent." };
}
