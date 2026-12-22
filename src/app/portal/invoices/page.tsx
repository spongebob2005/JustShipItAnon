import type { Metadata } from "next";
import { InvoiceTable } from "@/components/invoice-table";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { invoicesFor } from "@/lib/queries";

export const metadata: Metadata = { title: "Invoices" };

export default async function ClientInvoicesPage() {
  const user = await requireUser("portal");
  return (
    <>
      <PageHeader kicker="Billing" title="Invoices" />
      <InvoiceTable invoices={await invoicesFor(user)} area="portal" />
    </>
  );
}
