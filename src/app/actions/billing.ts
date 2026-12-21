"use server";

import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import type { Currency } from "dodopayments/resources/misc";
import { appUrl, currency, paymentsEnabled } from "@/lib/config";
import { get, run } from "@/lib/db";
import { invoiceFor } from "@/lib/queries";
import { dodo, settlePayment } from "@/lib/payments";
import type { Invoice } from "@/lib/types";

/** An open checkout is reused for this long; after that a fresh one is opened (the old one may have expired). */
const REUSE_CHECKOUT_MS = 60 * 60_000;

/** How long one "Pay" click may hold an invoice's checkout lock before another click can take it over. */
const CHECKOUT_LOCK_MS = 30_000;

/**
 * Client clicks "Pay": send them to a Dodo Payments checkout for exactly this invoice.
 * Uses one "pay what you want" product (DODO_PAYMENTS_PRODUCT_ID) with the invoice amount fixed per session.
 *
 * To avoid charging twice, an existing checkout is checked first: if it already has a payment the client
 * goes to the invoice page (paid or processing); if it's still open and recent, they go back to it.
 */
export async function payInvoice(formData: FormData) {
  const user = await requireUser("portal");
  if (!paymentsEnabled()) throw new Error("Online payments are not set up.");

  // invoiceFor 404s unless this account is the invoice's client (and it has been sent) or its developer;
  // only the client pays.
  const inv = await invoiceFor(user, Number(formData.get("id")));
  if (inv.client_id !== user.id) notFound();
  if (inv.status !== "sent") redirect(`/invoices/${inv.id}`);

  // One "Pay" click per invoice at a time, so two quick clicks can't open two checkouts. The lock is
  // in the database because the clicks may reach different server instances.
  const now = Date.now();
  const { changes: locked } = await run(
    "UPDATE invoices SET checkout_lock_until = ? WHERE id = ? AND (checkout_lock_until IS NULL OR checkout_lock_until < ?)",
    now + CHECKOUT_LOCK_MS, inv.id, now,
  );
  if (!locked) redirect(await afterOtherClick(inv.id));

  let target: string;
  try {
    target = await checkoutTarget(inv.id);
  } finally {
    await run("UPDATE invoices SET checkout_lock_until = NULL WHERE id = ?", inv.id);
  }
  redirect(target);
}

/** Another click holds the lock: wait for it to finish (up to the lock time), then go where it went. */
async function afterOtherClick(invoiceId: number): Promise<string> {
  const invoicePage = `/invoices/${invoiceId}`;
  for (const deadline = Date.now() + CHECKOUT_LOCK_MS; Date.now() < deadline; ) {
    await new Promise((r) => setTimeout(r, 500));
    const inv = await get<Pick<Invoice, "status" | "checkout_url" | "checkout_created_at"> & { checkout_lock_until: number | null }>(
      "SELECT status, checkout_url, checkout_created_at, checkout_lock_until FROM invoices WHERE id = ?",
      invoiceId,
    );
    if (!inv || inv.status !== "sent") return invoicePage;
    if (inv.checkout_lock_until && inv.checkout_lock_until > Date.now()) continue;
    const fresh = inv.checkout_url && inv.checkout_created_at && Date.now() - inv.checkout_created_at < REUSE_CHECKOUT_MS;
    return fresh ? inv.checkout_url! : invoicePage;
  }
  return invoicePage;
}

/** Where the "Pay" click should go: the invoice page, the open checkout, or a new one. */
async function checkoutTarget(invoiceId: number): Promise<string> {
  const inv = (await get<Invoice & { client_email: string; client_name: string }>(
    `SELECT i.*, u.email AS client_email, u.name AS client_name
       FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id WHERE i.id = ?`,
    invoiceId,
  ))!;
  const invoicePage = `/invoices/${inv.id}`;
  if (inv.status !== "sent") return invoicePage;

  if (inv.checkout_session_id) {
    const session = await dodo().checkoutSessions.retrieve(inv.checkout_session_id).catch(() => null);
    const payment = session?.payment_id ? await dodo().payments.retrieve(session.payment_id) : null;
    // Paid, or the bank is still confirming: never open a second checkout on top of it.
    if (payment && (payment.status === "succeeded" || payment.status === "processing")) {
      await settlePayment(payment);
      return `${invoicePage}?checkout=return`;
    }
    // No payment yet, or one the client can retry (declined card, 3-D Secure…): send them back to the same checkout.
    if (session && inv.checkout_url && inv.checkout_created_at && Date.now() - inv.checkout_created_at < REUSE_CHECKOUT_MS) {
      return inv.checkout_url;
    }
  }

  const base = await appUrl();
  const session = await dodo().checkoutSessions.create({
    product_cart: [{ product_id: process.env.DODO_PAYMENTS_PRODUCT_ID!, quantity: 1, amount: inv.amount_cents }],
    // Charge in the invoice's currency. Otherwise Dodo bills in the client's local currency (₹ for an
    // Indian address) and settlePayment, which checks the amount in CURRENCY, would never mark it paid.
    billing_currency: currency() as Currency,
    feature_flags: { allow_currency_selection: false },
    customer: { email: inv.client_email, name: inv.client_name },
    metadata: { invoice_id: String(inv.id) },
    return_url: `${base}${invoicePage}?checkout=return`,
    cancel_url: `${base}${invoicePage}?cancelled=1`,
  });
  if (!session.checkout_url) throw new Error("Dodo Payments did not return a checkout URL.");
  await run(
    "UPDATE invoices SET checkout_session_id = ?, checkout_url = ?, checkout_created_at = ? WHERE id = ?",
    session.session_id, session.checkout_url, Date.now(), inv.id,
  );
  return session.checkout_url;
}
