import type { UnwrapWebhookEvent } from "dodopayments/resources/webhooks";
import { revalidatePath } from "next/cache";
import { get } from "@/lib/db";
import { plansEnabled } from "@/lib/config";
import { dodo, settlePayment } from "@/lib/payments";
import { syncSubscription } from "@/lib/subscriptions";
import { logActivity } from "@/lib/queries";

/**
 * Dodo Payments → us. In the Dodo dashboard (Developer → Webhooks) add
 *   https://YOUR_DOMAIN/api/payments/webhook
 * subscribed to payment.succeeded, payment.failed and every subscription.* event, and put its secret in DODO_PAYMENTS_WEBHOOK_KEY.
 */
export async function POST(request: Request) {
  if (!process.env.DODO_PAYMENTS_API_KEY || !process.env.DODO_PAYMENTS_WEBHOOK_KEY) {
    return new Response("Payment webhooks are not configured", { status: 501 });
  }

  // The signature covers the exact bytes Dodo sent (Standard Webhooks), so verify the raw text.
  const body = await request.text();
  let event: UnwrapWebhookEvent;
  try {
    event = dodo().webhooks.unwrap(body, { headers: Object.fromEntries(request.headers) });
  } catch (e) {
    // Details go to our log only; the caller just learns it was rejected.
    console.warn("[payments] webhook rejected:", e instanceof Error ? e.message : e);
    return new Response("Invalid webhook signature", { status: 400 });
  }

  // Any change to a Pro subscription: the event only says which one, its current state is fetched from
  // Dodo. A failure here throws, so Dodo retries.
  if (event.type.startsWith("subscription.")) {
    const id = (event.data as { subscription_id?: string }).subscription_id;
    if (id && plansEnabled()) await syncSubscription(id);
    return Response.json({ received: true });
  }

  switch (event.type) {
    case "payment.succeeded": {
      if ((await settlePayment(event.data)) === "paid") await revalidateInvoice(Number(event.data.metadata?.invoice_id));
      break;
    }
    case "payment.failed": {
      const invoiceId = Number(event.data.metadata?.invoice_id);
      if (!Number.isInteger(invoiceId)) break; // a subscription payment: its own events cover it
      const inv = await get<{ project_id: number; title: string }>("SELECT project_id, title FROM invoices WHERE id = ?", invoiceId);
      if (inv) await logActivity(inv.project_id, null, `Online payment failed: ${inv.title}`);
      break;
    }
  }
  return Response.json({ received: true });
}

async function revalidateInvoice(id: number) {
  const inv = await get<{ project_id: number }>("SELECT project_id FROM invoices WHERE id = ?", id);
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/studio/invoices");
  revalidatePath("/portal/invoices");
  if (inv) {
    revalidatePath(`/studio/projects/${inv.project_id}`);
    revalidatePath(`/portal/projects/${inv.project_id}`);
  }
}
