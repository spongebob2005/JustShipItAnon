import DodoPayments from "dodopayments";
import type { Payment } from "dodopayments/resources/payments";
import { currency } from "./config";
import { get, run, tx } from "./db";
import { notifyDuplicatePayment, notifyInvoicePaid } from "./notify";
import { logActivity } from "./queries";
import type { Invoice } from "./types";

let client: DodoPayments | null = null;

/**
 * Dodo Payments client, created on first use so builds and pages work without keys.
 * Defaults to test mode; set DODO_PAYMENTS_ENVIRONMENT=live_mode to take real money.
 */
export function dodo(): DodoPayments {
  const bearerToken = process.env.DODO_PAYMENTS_API_KEY;
  if (!bearerToken) throw new Error("DODO_PAYMENTS_API_KEY is not set");
  return (client ??= new DodoPayments({
    bearerToken,
    webhookKey: process.env.DODO_PAYMENTS_WEBHOOK_KEY ?? null,
    // The SDK refuses both a base URL override and an environment, so only pick one.
    ...(process.env.DODO_PAYMENTS_BASE_URL
      ? {}
      : { environment: process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" ? ("live_mode" as const) : ("test_mode" as const) }),
  }));
}

/**
 * Marks an invoice paid from a Dodo payment, after checking it really is for this invoice,
 * succeeded, is in our currency, and covers the full amount (Dodo may add sales tax on top,
 * so "at least" rather than "exactly"). Safe to call more than once (webhook + return page):
 * only the first call changes anything or sends email.
 */
export async function settlePayment(payment: Payment): Promise<"paid" | "pending" | "ignored"> {
  const invoiceId = Number(payment.metadata?.invoice_id);
  if (!Number.isInteger(invoiceId)) return "ignored";
  const inv = await get<Invoice>("SELECT * FROM invoices WHERE id = ?", invoiceId);
  if (!inv) return "ignored";

  const amountOk = payment.total_amount >= inv.amount_cents && payment.currency.toUpperCase() === currency();
  if (!amountOk) {
    console.error(
      `[payments] payment ${payment.payment_id} (${payment.total_amount} ${payment.currency}) does not cover invoice ${inv.id} (${inv.amount_cents} ${currency()}); not marking paid`,
    );
    return "ignored";
  }
  if (payment.status !== "succeeded") return payment.status === "failed" || payment.status === "cancelled" ? "ignored" : "pending";

  const outcome = await tx(async (): Promise<"paid" | "duplicate" | "already"> => {
    const { changes } = await run(
      "UPDATE invoices SET status = 'paid', paid_at = ?, paid_via = 'online', payment_id = ? WHERE id = ? AND status != 'paid'",
      Date.now(), payment.payment_id, inv.id,
    );
    if (changes) {
      await logActivity(inv.project_id, null, `Invoice paid online: ${inv.title}`);
      return "paid";
    }
    // Already paid. Same payment reported again (webhook + return page): nothing to do.
    const current = await get<{ payment_id: string | null }>("SELECT payment_id FROM invoices WHERE id = ?", inv.id);
    if (current?.payment_id === payment.payment_id) return "already";
    // A different payment for an invoice that was already settled (a second checkout, or paid after the
    // studio marked it paid by hand): the client was charged twice. Flag it once per payment.
    const note = `Second payment received for ${inv.title} (Dodo payment ${payment.payment_id}): refund it from the Dodo dashboard`;
    if (await get("SELECT 1 AS seen FROM activity WHERE project_id = ? AND message = ?", inv.project_id, note)) return "already";
    await logActivity(inv.project_id, null, note);
    return "duplicate";
  });
  if (outcome === "paid") await notifyInvoicePaid(inv.id, "online");
  if (outcome === "duplicate") {
    console.error(`[payments] duplicate payment ${payment.payment_id} for already-paid invoice ${inv.id}; refund needed`);
    await notifyDuplicatePayment(inv.id, payment.payment_id, payment.total_amount);
  }
  return "paid";
}
