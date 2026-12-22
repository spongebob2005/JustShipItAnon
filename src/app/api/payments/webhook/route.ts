import type { UnwrapWebhookEvent } from "dodopayments/resources/webhooks";
import { revalidatePath } from "next/cache";
import { get } from "@/lib/db";
import { dodo, settlePayment } from "@/lib/payments";
import { logActivity } from "@/lib/queries";

/**
 * Dodo Payments → us. In the Dodo dashboard (Developer → Webhooks) add
 *   https://YOUR_DOMAIN/api/payments/webhook
 * subscribed to payment.succeeded and payment.failed, and put its secret in DODO_PAYMENTS_WEBHOOK_KEY.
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

  switch (event.type) {
    case "payment.succeeded": {
      if ((await settlePayment(event.data)) === "paid") await revalidateInvoice(Number(event.data.metadata?.invoice_id));
      break;
    }
    case "payment.failed": {
      const inv = await get<{ project_id: number; title: string }>(
        "SELECT project_id, title FROM invoices WHERE id = ?",
        Number(event.data.metadata?.invoice_id),
      );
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
