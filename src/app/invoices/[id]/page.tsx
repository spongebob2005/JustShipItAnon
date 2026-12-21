import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { site } from "@/content/site";
import { requireUser } from "@/lib/auth";
import { day, invoiceCode, invoiceStatus, money, projectCode } from "@/lib/format";
import { payInvoice } from "@/app/actions/billing";
import { Submit } from "@/components/forms";
import { paymentsEnabled } from "@/lib/config";
import { invoiceFor } from "@/lib/queries";
import { dodo, settlePayment } from "@/lib/payments";

export const metadata: Metadata = { title: "Invoice" };

type Search = { checkout?: string; cancelled?: string };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const user = await requireUser();
  const id = Number((await params).id);
  let inv = await invoiceFor(user, id);
  const { checkout, cancelled } = await searchParams;
  const returned = checkout === "return";

  // Back from Dodo checkout. Ask Dodo directly about the session we created for this invoice
  // (never trust the URL), since the webhook may not have arrived yet or isn't set up locally.
  // settlePayment is idempotent, so racing the webhook is fine.
  let returnState: "paid" | "pending" | null = null;
  if (returned && paymentsEnabled() && inv.status !== "paid" && inv.checkout_session_id) {
    try {
      const session = await dodo().checkoutSessions.retrieve(inv.checkout_session_id);
      if (session.payment_id) {
        const result = await settlePayment(await dodo().payments.retrieve(session.payment_id));
        if (result === "pending") returnState = "pending";
        inv = await invoiceFor(user, id);
      } else {
        returnState = "pending";
      }
    } catch (e) {
      console.error("[payments] could not confirm checkout session", e);
    }
  }
  if (returned && inv.status === "paid") returnState = "paid";
  const isClient = inv.client_id === user.id;
  const canPay = isClient && inv.status === "sent" && paymentsEnabled();
  const back = isClient ? `/portal/projects/${inv.project_id}` : `/studio/projects/${inv.project_id}`;
  const st = invoiceStatus[inv.status];

  return (
    <div className="min-h-dvh px-5 py-10 print:p-0">
      <div className="no-print mx-auto mb-6 flex max-w-3xl items-center justify-between">
        <Link href={back} className="label hover:!text-signal">← Back to project</Link>
        <PrintButton />
      </div>
      {returnState === "paid" && (
        <p role="status" className="no-print mx-auto mb-6 max-w-3xl border-2 border-good bg-good/10 px-4 py-3 font-semibold text-good">
          ✓ Payment received. Thank you! A receipt is on its way to your inbox.
        </p>
      )}
      {returnState === "pending" && (
        <p role="status" className="no-print mx-auto mb-6 max-w-3xl border-2 border-warn bg-warn/10 px-4 py-3 font-semibold text-warn">
          Your payment is processing. This page will show it as paid once your bank confirms it.
        </p>
      )}
      {cancelled && inv.status !== "paid" && (
        <p role="status" className="no-print mx-auto mb-6 max-w-3xl border-2 border-ink bg-paper-2 px-4 py-3 text-sm">
          Payment cancelled. Nothing was charged. You can try again whenever you&apos;re ready.
        </p>
      )}
      <article className="mx-auto max-w-3xl border-2 border-ink bg-card p-8 sm:p-12 print:border-0">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-ink pb-8">
          <div>
            <Logo />
            <p className="mt-3 break-all text-sm text-muted">{site.email}</p>
          </div>
          <div className="text-right">
            <p className="display text-4xl">Invoice</p>
            <p className="mt-1 font-mono text-sm">{invoiceCode(inv.id, inv.created_at)}</p>
            <p className={`mt-3 inline-block border-2 px-3 py-1 font-mono text-sm font-bold tone-${st.tone}`}>{inv.status === "paid" ? "PAID" : st.label.toUpperCase()}</p>
          </div>
        </header>

        <div className="grid gap-6 py-8 grid-cols-1 sm:grid-cols-3">
          <div>
            <p className="label">Billed to</p>
            <p className="mt-1 font-semibold">{inv.client_company ?? inv.client_name}</p>
            {inv.client_company && <p className="text-sm">{inv.client_name}</p>}
            <p className="text-sm text-muted">{inv.client_email}</p>
          </div>
          <div>
            <p className="label">Issued</p>
            <p className="mt-1 font-semibold">{day(inv.created_at)}</p>
          </div>
          <div>
            <p className="label">{inv.status === "paid" ? "Paid" : "Due"}</p>
            <p className="mt-1 font-semibold">{inv.status === "paid" ? day(inv.paid_at) : day(inv.due_date)}</p>
          </div>
        </div>

        <table className="table">
          <thead>
            <tr><th>Description</th><th className="text-right">Amount</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <p className="font-semibold">{inv.title}</p>
                <p className="text-xs text-muted">{inv.project_name} · {projectCode(inv.project_id)}</p>
              </td>
              <td className="text-right font-mono">{money(inv.amount_cents)}</td>
            </tr>
          </tbody>
        </table>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-6 border-t-2 border-ink pt-4">
          <div className="no-print">
            {canPay && (
              <form action={payInvoice}>
                <input type="hidden" name="id" value={inv.id} />
                <Submit className="btn btn-signal px-6 py-3 text-base" pendingText="Opening secure checkout…">
                  Pay {money(inv.amount_cents)} online →
                </Submit>
                <p className="mt-2 text-xs text-muted">Secure checkout by Dodo Payments. We never see your payment details.</p>
              </form>
            )}
          </div>
          <div className="ml-auto text-right">
            <p className="label">Total</p>
            <p className="display text-4xl">{money(inv.amount_cents)}</p>
          </div>
        </div>

        <footer className="mt-12 border-t-2 border-line pt-6 text-sm text-muted">
          {inv.status === "paid"
            ? `Thank you. This invoice has been paid in full${inv.paid_via === "online" ? " online" : ""}.`
            : `${canPay ? "Pay online above, or use" : "Payment details were sent with"} the bank details from your contract. Questions about this invoice? Email ${site.email} and quote ${invoiceCode(inv.id, inv.created_at)}.`}
        </footer>
      </article>
    </div>
  );
}
