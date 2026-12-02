import DodoPayments from "dodopayments";
import type { Payment } from "dodopayments/resources/payments";
import { currency } from "./config";
import { get, run, tx } from "./db";
import { notifyInvoicePaid } from "./notify";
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
  const inv = get<Invoice>("SELECT * FROM invoices WHERE id = ?", invoiceId);
  if (!inv) return "ignored";

  const amountOk = payment.total_amount >= inv.amount_cents && payment.currency.toUpperCase() === currency();
  if (!amountOk) {
    console.error(
      `[payments] payment ${payment.payment_id} (${payment.total_amount} ${payment.currency}) does not cover invoice ${inv.id} (${inv.amount_cents} ${currency()}); not marking paid`,
    );
    return "ignored";
  }
  if (payment.status !== "succeeded") return payment.status === "failed" || payment.status === "cancelled" ? "ignored" : "pending";

  const changed = tx(() => {
    const { changes } = run(
      "UPDATE invoices SET status = 'paid', paid_at = ?, paid_via = 'online', payment_id = ? WHERE id = ? AND status != 'paid'",
      Date.now(), payment.payment_id, inv.id,
    );
    if (changes) logActivity(inv.project_id, null, `Invoice paid online: ${inv.title}`);
    return changes > 0;
  });
  if (changed) await notifyInvoicePaid(inv.id, "online");
  return "paid";
}
