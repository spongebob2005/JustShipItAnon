import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { currency } from "@/lib/config";
import { csv } from "@/lib/csv";
import { invoiceCode } from "@/lib/format";
import { hasPro } from "@/lib/plans";
import { allInvoicesOf } from "@/lib/queries";

const isoDay = (ms: number | null) => (ms ? new Date(ms).toISOString().slice(0, 10) : "");

/** Studio → Invoices → Download CSV (Pro): every invoice of the signed-in developer. */
export async function GET() {
  const user = await requireUser("studio");
  if (!(await hasPro(user.id))) redirect("/account#plan");
  const rows = await allInvoicesOf(user.id);
  const body = csv([
    ["Invoice", "Title", "Project", "Client", "Client email", "Status", "Amount", "Currency", "Issued", "Due", "Paid"],
    ...rows.map((i) => [
      invoiceCode(i.id, i.created_at), i.title, i.project_name, i.client_company ?? i.client_name, i.client_email, i.status,
      (i.amount_cents / 100).toFixed(2), currency(), isoDay(i.created_at), i.due_date ?? "", isoDay(i.paid_at),
    ]),
  ]);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="invoices-${isoDay(Date.now())}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
