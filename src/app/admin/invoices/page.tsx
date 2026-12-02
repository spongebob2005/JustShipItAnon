import type { Metadata } from "next";
import { InvoiceTable } from "@/components/invoice-table";
import { PageHeader, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { money } from "@/lib/format";
import { invoicesFor } from "@/lib/queries";

export const metadata: Metadata = { title: "Invoices" };

export default async function AdminInvoicesPage() {
  const user = await requireUser("admin");
  const invoices = invoicesFor(user);
  const sum = (s: string) => invoices.filter((i) => i.status === s).reduce((a, i) => a + i.amount_cents, 0);

  return (
    <>
      <PageHeader kicker="Billing" title="Invoices" />
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Outstanding" value={money(sum("sent"))} accent={sum("sent") > 0} />
        <Stat label="Collected" value={money(sum("paid"))} />
        <Stat label="Drafts" value={money(sum("draft"))} hint="not visible to clients" />
      </div>
      <p className="mb-3 text-sm text-muted">Create invoices from a project page.</p>
      <InvoiceTable invoices={invoices} admin />
    </>
  );
}
