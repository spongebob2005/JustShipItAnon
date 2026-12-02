"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { appUrl, paymentsEnabled } from "@/lib/config";
import { run } from "@/lib/db";
import { invoiceFor } from "@/lib/queries";
import { dodo } from "@/lib/payments";

/**
 * Client clicks "Pay": open a Dodo Payments checkout for exactly this invoice and send them there.
 * Uses one "pay what you want" product (DODO_PAYMENTS_PRODUCT_ID) with the invoice amount fixed per session.
 */
export async function payInvoice(formData: FormData) {
  const user = await requireUser("client");
  if (!paymentsEnabled()) throw new Error("Online payments are not set up.");

  // invoiceFor 404s unless this client owns the invoice and it has been sent.
  const inv = invoiceFor(user, Number(formData.get("id")));
  if (inv.status !== "sent") redirect(`/invoices/${inv.id}`);

  const base = await appUrl();
  const session = await dodo().checkoutSessions.create({
    product_cart: [{ product_id: process.env.DODO_PAYMENTS_PRODUCT_ID!, quantity: 1, amount: inv.amount_cents }],
    customer: { email: user.email, name: user.name },
    metadata: { invoice_id: String(inv.id) },
    return_url: `${base}/invoices/${inv.id}?checkout=return`,
    cancel_url: `${base}/invoices/${inv.id}?cancelled=1`,
  });

  run("UPDATE invoices SET checkout_session_id = ? WHERE id = ?", session.session_id, inv.id);
  if (!session.checkout_url) throw new Error("Dodo Payments did not return a checkout URL.");
  redirect(session.checkout_url);
}
