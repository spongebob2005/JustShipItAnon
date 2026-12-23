import type { RequestStatus } from "./requests";
import type { DeliverableStatus, Invoice, InvoiceStatus, ProjectStatus } from "./types";

export const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: process.env.CURRENCY ?? "USD", maximumFractionDigits: 0 }).format(cents / 100);

export const day = (d: string | number | null | undefined) => {
  if (d === null || d === undefined || d === "") return "—";
  const date = typeof d === "number" ? new Date(d) : new Date(`${d}T00:00:00`);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

export function ago(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return day(ms);
}

export const projectCode = (id: number) => `JSI-${String(id).padStart(4, "0")}`;
export const invoiceCode = (id: number, createdAt: number) => `INV-${new Date(createdAt).getFullYear()}-${String(id).padStart(4, "0")}`;

export const projectStatus: Record<ProjectStatus, { label: string; tone: Tone }> = {
  intake: { label: "Intake", tone: "neutral" },
  building: { label: "Building", tone: "info" },
  review: { label: "In review", tone: "warn" },
  shipped: { label: "Shipped", tone: "good" },
  paused: { label: "On hold", tone: "muted" },
};

export const deliverableStatus: Record<DeliverableStatus, { label: string; tone: Tone }> = {
  in_review: { label: "Awaiting review", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  changes_requested: { label: "Changes requested", tone: "bad" },
};

export const invoiceStatus: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "muted" },
  sent: { label: "Due", tone: "warn" },
  paid: { label: "Paid", tone: "good" },
};

export const requestStatus: Record<RequestStatus, { label: string; tone: Tone }> = {
  waiting: { label: "Waiting for an answer", tone: "warn" },
  accepted: { label: "Accepted", tone: "good" },
  declined: { label: "Declined", tone: "bad" },
  withdrawn: { label: "Withdrawn", tone: "muted" },
  expired: { label: "No answer in time", tone: "muted" },
};

export type Tone = "neutral" | "info" | "warn" | "good" | "bad" | "muted";

export const pct = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));

/**
 * Paid through checkout: real money moved, so the record stays as it is. Reopening it would show the
 * client a Pay button again (they could pay twice); refunds are made in the Dodo dashboard.
 */
export const paymentLocked = (inv: Pick<Invoice, "status" | "paid_via">) => inv.status === "paid" && inv.paid_via === "online";
