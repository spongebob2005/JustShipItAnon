import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { parseAccent, readableOn } from "@/lib/accent";
import { requireUser } from "@/lib/auth";
import { day, invoiceCode, invoiceStatus, money, projectCode } from "@/lib/format";
import { hasPro } from "@/lib/plans";
import { invoiceFor } from "@/lib/queries";

export const metadata: Metadata = { title: "Invoice" };

/** The host a payment link goes to, shown under the button so the client knows where they're sent. */
const hostOf = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const inv = await invoiceFor(user, Number((await params).id));
  const pro = await hasPro(inv.developer_id);
  const accent = pro ? parseAccent(inv.accent_color) : null;
  const isClient = inv.client_id === user.id;
  const back = isClient ? `/portal/projects/${inv.project_id}` : `/studio/projects/${inv.project_id}`;
  const st = invoiceStatus[inv.status];
  const code = invoiceCode(inv.id, inv.created_at);
  const unpaid = inv.status !== "paid";
  const payHost = inv.payment_link ? hostOf(inv.payment_link) : null;
  const hasPaymentDetails = Boolean(payHost || inv.payment_note);

  return (
    <main className="min-h-dvh px-5 py-10 print:p-0">
      <div className="no-print mx-auto mb-6 flex max-w-3xl items-center justify-between">
        <Link href={back} className="label hover:!text-signal-text">← Back to project</Link>
        <PrintButton />
      </div>
      {!isClient && unpaid && !hasPaymentDetails && (
        <p role="status" className="no-print mx-auto mb-6 max-w-3xl border-2 border-warn bg-warn/10 px-4 py-3 text-sm font-semibold text-warn">
          This invoice doesn&apos;t say how to pay you yet. Add a payment link or instructions in{" "}
          <Link href="/account" className="underline">Account → Invoice details</Link>.
        </p>
      )}
      {isClient && unpaid && Boolean(inv.developer_suspended) && (
        <p role="alert" className="mx-auto mb-6 max-w-3xl border-2 border-bad bg-card px-4 py-3 text-sm font-semibold text-bad">
          This developer&apos;s account is suspended. Check with them before you pay.
        </p>
      )}
      <article className="mx-auto max-w-3xl border-2 border-ink bg-card p-6 [overflow-wrap:anywhere] sm:p-12 print:border-0" style={accent ? { borderTop: `10px solid ${accent}` } : undefined}>
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-ink pb-8">
          <div className="min-w-0">
            <p className="label">From</p>
            <p className="mt-1 text-xl font-bold">{inv.issuer_name}</p>
            {inv.issuer_address && <p className="mt-1 whitespace-pre-line text-sm">{inv.issuer_address}</p>}
            {inv.issuer_email && <p className="mt-1 break-all text-sm text-muted">{inv.issuer_email}</p>}
            {inv.issuer_tax_id && <p className="mt-1 text-sm text-muted">Tax ID: {inv.issuer_tax_id}</p>}
          </div>
          <div className="sm:text-right">
            <h1 className="display text-4xl">Invoice</h1>
            <p className="mt-1 font-mono text-sm">{code}</p>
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
          {unpaid && hasPaymentDetails ? (
            <div className="min-w-0 max-w-md">
              <p className="label">How to pay</p>
              {payHost && (
                <div className="mt-2">
                  <a
                    href={inv.payment_link!}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="no-print btn btn-signal px-6 py-3 text-base"
                    style={accent ? { background: accent, color: readableOn(accent) } : undefined}
                  >
                    Pay {money(inv.amount_cents)} →
                  </a>
                  <p className="no-print mt-2 break-words text-xs text-muted">
                    Opens {payHost}, set up by {inv.issuer_name}, not by JustShipItAnon. Quote {code} with your payment.
                  </p>
                  <p className="hidden break-all text-sm print:block">Pay at {inv.payment_link}</p>
                </div>
              )}
              {inv.payment_note && <p className="mt-3 whitespace-pre-line break-words text-sm">{inv.payment_note}</p>}
            </div>
          ) : (
            <div />
          )}
          <div className="ml-auto text-right">
            <p className="label">Total</p>
            <p className="display text-4xl">{money(inv.amount_cents)}</p>
          </div>
        </div>

        <footer className="mt-12 border-t-2 border-line pt-6 text-sm text-muted">
          <p>
            {unpaid
              ? `Questions about this invoice? ${inv.issuer_email ? `Email ${inv.issuer_email}` : `Message ${inv.issuer_name} on your project page`} and quote ${code}.`
              : `Thank you. This invoice has been paid in full${inv.paid_via === "online" ? " online" : ""}.`}
          </p>
          {!pro && (
            <p className="mt-4 text-xs">
              Sent via{" "}
              <Link href="/" className="font-semibold hover:!text-signal-text">
                JustShipIt<span className="text-signal-text">/</span>Anon
              </Link>
            </p>
          )}
        </footer>
      </article>
    </main>
  );
}
