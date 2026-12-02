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
    return new Response(`Webhook signature check failed: ${e instanceof Error ? e.message : "unknown"}`, { status: 400 });
  }

  switch (event.type) {
    case "payment.succeeded": {
      if ((await settlePayment(event.data)) === "paid") revalidateInvoice(Number(event.data.metadata?.invoice_id));
      break;
    }
    case "payment.failed": {
      const inv = get<{ project_id: number; title: string }>(
        "SELECT project_id, title FROM invoices WHERE id = ?",
        Number(event.data.metadata?.invoice_id),
      );
      if (inv) logActivity(inv.project_id, null, `Online payment failed: ${inv.title}`);
      break;
    }
  }
  return Response.json({ received: true });
}

function revalidateInvoice(id: number) {
  const inv = get<{ project_id: number }>("SELECT project_id FROM invoices WHERE id = ?", id);
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/admin/invoices");
  revalidatePath("/portal/invoices");
  if (inv) {
    revalidatePath(`/admin/projects/${inv.project_id}`);
    revalidatePath(`/portal/projects/${inv.project_id}`);
  }
}
