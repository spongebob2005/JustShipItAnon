import Link from "next/link";
import { day, invoiceCode, invoiceStatus, money } from "@/lib/format";
import type { InvoiceRow } from "@/lib/queries";
import type { Area } from "@/lib/types";
import { Badge, Empty } from "./ui";

export function InvoiceTable({ invoices, area }: { invoices: InvoiceRow[]; area: Area }) {
  const studio = area === "studio";
  if (invoices.length === 0) return <Empty>No invoices yet.</Empty>;
  return (
    <div className="card scroll-x relative">
      <table className="table min-w-[680px]">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Project</th>
            {studio && <th>Client</th>}
            <th>Due</th>
            <th>Status</th>
            <th className="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((i) => (
            <tr key={i.id} className="hover:bg-paper-2">
              <td>
                <Link href={`/invoices/${i.id}`} className="group block">
                  <span className="whitespace-nowrap font-mono text-xs text-signal-text">{invoiceCode(i.id, i.created_at)}</span>
                  <span className="block font-bold group-hover:underline">{i.title}</span>
                </Link>
              </td>
              <td>
                <Link href={`/${area}/projects/${i.project_id}`} className="hover:text-signal-text">{i.project_name}</Link>
              </td>
              {studio && <td>{i.client_company ?? i.client_name}</td>}
              <td className="whitespace-nowrap font-mono text-xs">{i.status === "paid" ? `paid ${day(i.paid_at)}${i.paid_via === "online" ? " · online" : ""}` : day(i.due_date)}</td>
              <td><Badge tone={invoiceStatus[i.status].tone}>{invoiceStatus[i.status].label}</Badge></td>
              <td className="text-right font-mono font-bold">{money(i.amount_cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
