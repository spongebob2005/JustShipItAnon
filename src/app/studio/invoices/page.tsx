import type { Metadata } from "next";
import { InvoiceTable } from "@/components/invoice-table";
import { ListFilters, Pager } from "@/components/list-controls";
import { PageHeader, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { invoiceStatus, money } from "@/lib/format";
import { hasPro } from "@/lib/plans";
import { pageQuery, type SearchParams } from "@/lib/paging";
import { invoicesPage, invoiceTotals } from "@/lib/queries";
import { INVOICE_STATUSES } from "@/lib/types";

export const metadata: Metadata = { title: "Invoices" };

export default async function StudioInvoicesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser("studio");
  const query = pageQuery(await searchParams, 50);
  const [invoices, totals, pro] = await Promise.all([invoicesPage(query, user.id), invoiceTotals(user.id), hasPro(user.id)]);
  const sum = (s: keyof typeof totals) => totals[s];

  return (
    <>
      <PageHeader kicker="Billing" title="Invoices">
        {pro && <a href="/studio/invoices/export" download className="btn btn-sm">Download CSV</a>}
      </PageHeader>
      <div className="mb-8 grid gap-4 grid-cols-1 sm:grid-cols-3">
        <Stat label="Outstanding" value={money(sum("sent"))} accent={sum("sent") > 0} />
        <Stat label="Collected" value={money(sum("paid"))} />
        <Stat label="Drafts" value={money(sum("draft"))} hint="not visible to clients" />
      </div>
      <p className="mb-3 text-sm text-muted">Create invoices from a project page.</p>
      <ListFilters
        path="/studio/invoices"
        query={query}
        placeholder="Search invoices, projects or clients"
        statuses={INVOICE_STATUSES.map((s) => ({ value: s, label: invoiceStatus[s].label }))}
      />
      <InvoiceTable invoices={invoices.rows} area="studio" />
      <Pager path="/studio/invoices" page={invoices} query={query} />
    </>
  );
}
