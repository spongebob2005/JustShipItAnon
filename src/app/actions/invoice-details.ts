"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { get, run, tx } from "@/lib/db";
import { queueEmails, renderEmail } from "@/lib/email";
import { mentionsPlatform, PLATFORM_NAME_ERROR, plainName } from "@/lib/names";
import { checkCurrentPassword, hasPassword } from "@/lib/password-check";
import { consume, type Limit, waitMessage } from "@/lib/rate-limit";
import { hashToken, looksLikeToken, newToken } from "@/lib/tokens";
import type { FormState } from "@/lib/types";

/** How long a contact-email confirmation link works. */
const CONTACT_TTL_MS = 24 * 60 * 60_000;
/** Confirmation emails one account can send to new contact addresses. */
const CONTACT_LINKS: Limit = { limit: 3, windowMs: 60 * 60_000 };

const optional = (max: number, what: string) => z.string().max(max, `${what} is too long (${max} characters at most).`);

const Details = z.object({
  business_name: optional(160, "Business name")
    .transform(plainName)
    .refine((v) => !mentionsPlatform(v), PLATFORM_NAME_ERROR),
  contact_email: z.union([z.literal(""), z.string().max(200, "Contact email is too long.").email("Enter a valid contact email.")]),
  invoice_address: optional(500, "Address"),
  tax_id: optional(60, "Tax ID"),
  payment_link: z.union([
    z.literal(""),
    z
      .string()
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

type Current = { contact_email: string | null; payment_link: string | null; payment_note: string | null; pending: string | null };

/**
 * A developer's issuer and payment details, shown on every invoice they send.
 *
 * Changing where clients pay or reply (payment link, instructions, contact email) needs the current
 * password, and the sign-in address is told about payment changes, so a stolen session can't quietly
 * send a developer's clients' money elsewhere. A new contact email is only used once its inbox confirms it.
 */
export async function updateInvoiceDetails(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser("studio");
  const fields = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "").trim()])) as Record<(typeof FIELDS)[number], string>;
  const parsed = Details.safeParse(fields);
  if (!parsed.success) return { error: parsed.error.issues[0].message, fields };
  const d = { ...parsed.data, contact_email: parsed.data.contact_email.toLowerCase() };

  const now = await get<Current>(
    `SELECT contact_email, payment_link, payment_note,
            (SELECT email FROM contact_confirmations c WHERE c.user_id = u.id ORDER BY expires_at DESC LIMIT 1) AS pending
       FROM users u WHERE id = ?`,
    user.id,
  );
  if (!now) return { error: "Account not found." };

  const paymentChanged = (d.payment_link || null) !== now.payment_link || (d.payment_note || null) !== now.payment_note;
  const contactChanged = d.contact_email !== (now.contact_email ?? "") && d.contact_email !== (now.pending ?? "");
  if ((paymentChanged || contactChanged) && (await hasPassword(user.id))) {
    const error = await checkCurrentPassword(user.id, formData);
    if (error) return { error: `${error} It's needed to change the payment details or contact email.`, fields };
  }

  // A new address other than the (already confirmed) sign-in email waits for a click from its inbox.
  const needsConfirming = contactChanged && d.contact_email !== "" && d.contact_email !== user.email.toLowerCase();
  if (needsConfirming) {
    const wait = await consume([[`contactlink:${user.id}`, CONTACT_LINKS]]);
    if (wait) return { error: waitMessage(wait), fields };
  }

  const token = needsConfirming ? newToken() : null;
  await tx(async () => {
    await run(
      "UPDATE users SET business_name = ?, invoice_address = ?, tax_id = ?, payment_link = ?, payment_note = ? WHERE id = ? AND is_developer = 1",
      d.business_name || null, d.invoice_address || null, d.tax_id || null, d.payment_link || null, d.payment_note || null, user.id,
    );
    if (contactChanged) {
      await run("DELETE FROM contact_confirmations WHERE user_id = ? OR expires_at < ?", user.id, Date.now());
      if (token) {
        await run(
          "INSERT INTO contact_confirmations (token_hash, user_id, email, expires_at) VALUES (?, ?, ?, ?)",
          hashToken(token), user.id, d.contact_email, Date.now() + CONTACT_TTL_MS,
        );
      } else {
        await run("UPDATE users SET contact_email = ? WHERE id = ?", d.contact_email || null, user.id);
      }
    }
  });

  const base = await appUrl();
  if (token) {
    // Goes to an address nobody has confirmed, so it repeats nothing the developer typed (not even a name).
    queueEmails([
      {
        ...renderEmail({
          to: d.contact_email,
          subject: "Confirm your contact email on JustShipItAnon",
          heading: "Confirm this address",
          paragraphs: [
            "Hi there,",
            "A developer account on JustShipItAnon asked to show this address on its invoices and to receive its clients' replies here. If that's you, confirm it below. The link works for 24 hours.",
            "If it isn't you, ignore this email: the address won't be used.",
          ],
          cta: { label: "Confirm this address", url: `${base}/contact?token=${token}` },
        }),
        secret: token,
      },
    ]);
  }
  if (paymentChanged) {
    queueEmails([
      renderEmail({
        to: user.email,
        subject: "Your payment details changed",
        heading: "Your payment details changed",
        paragraphs: [
          `Hi ${user.name.split(" ")[0]},`,
          "The payment link or payment instructions on your JustShipItAnon invoices were just changed. Your clients now see the new ones on every unpaid invoice.",
          "If you didn't make this change, choose a new password now (it signs out every other device), then put your payment details back in Account.",
        ],
        cta: { label: "Check your details", url: `${base}/account` },
      }),
    ]);
  }

  revalidatePath("/account");
  return {
    ok: true,
    message: token
      ? `Saved. We sent a link to ${d.contact_email}: it shows on your invoices once you confirm it there.`
      : "Invoice details saved. They show on all your invoices, including ones already sent.",
  };
}

/** The button on the page a contact-email link opens (a button, so a mail scanner opening the link doesn't use it). */
export async function confirmContactEmail(_: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  if (!looksLikeToken(token)) return { error: "This link has expired or was already used." };
  const hash = hashToken(token);
  const row = await get<{ user_id: number; email: string }>(
    "SELECT user_id, email FROM contact_confirmations WHERE token_hash = ? AND expires_at > ?",
    hash, Date.now(),
  );
  if (!row) return { error: "This link has expired or was already used." };
  // Only the request that deletes the row confirms, so two clicks at once can't both use it.
  const { changes } = await run("DELETE FROM contact_confirmations WHERE token_hash = ?", hash);
  if (!changes) return { error: "This link has expired or was already used." };
  await run("UPDATE users SET contact_email = ? WHERE id = ? AND is_developer = 1", row.email, row.user_id);
  return { ok: true, message: `Confirmed. ${row.email} now shows on the invoices and gets the replies.` };
}

