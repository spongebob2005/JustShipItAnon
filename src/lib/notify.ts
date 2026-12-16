/**
 * Who gets emailed when something happens. Every function looks up what it needs,
 * builds the messages, and queues them to send after the response.
 *
 * Studio recipients: STUDIO_NOTIFY_EMAIL (comma-separated) if set, otherwise every admin account.
 */
import { appUrl } from "./config";
import { all, get } from "./db";
import { queueEmails, renderEmail, sendEmail, type EmailMessage } from "./email";
import { day, invoiceCode, leadCode, money, projectCode } from "./format";
import type { Invoice, Lead } from "./types";

type ProjectInfo = { id: number; name: string; client_name: string; client_email: string; client_company: string | null };

const projectInfo = (projectId: number) =>
  get<ProjectInfo>(
    `SELECT p.id, p.name, u.name AS client_name, u.email AS client_email, u.company AS client_company
       FROM projects p JOIN users u ON u.id = p.client_id WHERE p.id = ?`,
    projectId,
  );

async function studioRecipients(): Promise<string[]> {
  const fixed = process.env.STUDIO_NOTIFY_EMAIL?.split(",").map((s) => s.trim()).filter(Boolean);
  if (fixed?.length) return fixed;
  return (await all<{ email: string }>("SELECT email FROM users WHERE role = 'admin'")).map((u) => u.email);
}

const firstName = (name: string) => name.split(" ")[0];

/* ---------------- deliverables ---------------- */

export async function notifyDeliverableShipped(projectId: number, title: string, version: number, notes: string) {
  const p = await projectInfo(projectId);
  if (!p) return;
  const base = await appUrl();
  queueEmails([
    renderEmail({
      to: p.client_email,
      subject: `Ready for review: ${title} v${version} · ${p.name}`,
      heading: `${title} v${version} is ready for review`,
      paragraphs: [
        `Hi ${firstName(p.client_name)},`,
        `We just shipped a new deliverable on ${p.name} (${projectCode(p.id)}). Take a look, then approve it or request changes from your project page.`,
      ],
      quote: notes || null,
      cta: { label: "Review it", url: `${base}/portal/projects/${p.id}` },
    }),
  ]);
}

export async function notifyDeliverableReviewed(
  projectId: number,
  title: string,
  version: number,
  decision: "approved" | "changes_requested",
  note: string,
  reviewer: string,
) {
  const p = await projectInfo(projectId);
  if (!p) return;
  const base = await appUrl();
  const approved = decision === "approved";
  queueEmails(
    (await studioRecipients()).map((to) =>
      renderEmail({
        to,
        subject: `${approved ? "Approved" : "Changes requested"}: ${title} v${version} · ${p.name}`,
        heading: approved ? `${title} v${version} was approved` : `Changes requested on ${title} v${version}`,
        paragraphs: [
          `${reviewer} (${p.client_company ?? p.client_name}) ${approved ? "approved" : "requested changes on"} ${title} v${version} in ${p.name}.`,
        ],
        quote: note || null,
        cta: { label: "Open the project", url: `${base}/admin/projects/${p.id}` },
      }),
    ),
  );
}

/* ---------------- messages ---------------- */

export async function notifyMessage(projectId: number, authorRole: "admin" | "client", authorName: string, body: string) {
  const p = await projectInfo(projectId);
  if (!p) return;
  const base = await appUrl();
  const toClient = authorRole === "admin";
  const recipients = toClient ? [p.client_email] : await studioRecipients();
  queueEmails(
    recipients.map((to) =>
      renderEmail({
        to,
        subject: `New message on ${p.name}`,
        heading: `${authorName} sent a message`,
        paragraphs: [`On ${p.name} (${projectCode(p.id)}):`],
        quote: body,
        cta: { label: "Reply", url: `${base}/${toClient ? "portal" : "admin"}/projects/${p.id}` },
      }),
    ),
  );
}

/* ---------------- invoices ---------------- */

type InvoiceInfo = Invoice & ProjectInfo & { project_id: number };
const invoiceInfo = (invoiceId: number) =>
  get<InvoiceInfo>(
    `SELECT i.*, p.name, u.name AS client_name, u.email AS client_email, u.company AS client_company
       FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id WHERE i.id = ?`,
    invoiceId,
  );

export async function notifyInvoiceSent(invoiceId: number) {
  const inv = await invoiceInfo(invoiceId);
  if (!inv) return;
  const base = await appUrl();
  queueEmails([
    renderEmail({
      to: inv.client_email,
      subject: `Invoice ${invoiceCode(inv.id, inv.created_at)}: ${money(inv.amount_cents)} · ${inv.name}`,
      heading: `New invoice: ${inv.title}`,
      paragraphs: [
        `Hi ${firstName(inv.client_name)},`,
        `Here's an invoice for ${money(inv.amount_cents)} on ${inv.name}${inv.due_date ? `, due ${day(inv.due_date)}` : ""}.`,
        "You can view, print or pay it from your client portal.",
      ],
      cta: { label: "View invoice", url: `${base}/invoices/${inv.id}` },
    }),
  ]);
}

export async function notifyInvoicePaid(invoiceId: number, via: "online" | "manual") {
  const inv = await invoiceInfo(invoiceId);
  if (!inv) return;
  const base = await appUrl();
  const code = invoiceCode(inv.id, inv.created_at);
  const messages: EmailMessage[] = [
    renderEmail({
      to: inv.client_email,
      subject: `Payment received: ${code}`,
      heading: "Thanks, payment received",
      paragraphs: [
        `Hi ${firstName(inv.client_name)},`,
        `We've received ${money(inv.amount_cents)} for ${inv.title} on ${inv.name}. Your receipt is the invoice page below, marked paid.`,
      ],
      cta: { label: "View receipt", url: `${base}/invoices/${inv.id}` },
    }),
  ];
  if (via === "online") {
    messages.push(
      ...(await studioRecipients()).map((to) =>
        renderEmail({
          to,
          subject: `Paid online: ${money(inv.amount_cents)} from ${inv.client_company ?? inv.client_name}`,
          heading: `${code} was paid online`,
          paragraphs: [`${inv.client_company ?? inv.client_name} paid ${money(inv.amount_cents)} for ${inv.title} (${inv.name}) by card.`],
          cta: { label: "Open the project", url: `${base}/admin/projects/${inv.project_id}` },
        }),
      ),
    );
  }
  queueEmails(messages);
}

/** The client paid an invoice that was already paid: tell the studio so they refund it. */
export async function notifyDuplicatePayment(invoiceId: number, paymentId: string, amountCents: number) {
  const inv = await invoiceInfo(invoiceId);
  if (!inv) return;
  const base = await appUrl();
  const code = invoiceCode(inv.id, inv.created_at);
  queueEmails(
    (await studioRecipients()).map((to) =>
      renderEmail({
        to,
        subject: `Refund needed: ${code} was paid twice`,
        heading: `${code} was paid twice`,
        paragraphs: [
          `${inv.client_company ?? inv.client_name} made a second payment of ${money(amountCents)} for ${inv.title} (${inv.name}), which was already paid.`,
          `Refund Dodo payment ${paymentId} from the Dodo Payments dashboard.`,
        ],
        cta: { label: "Open the project", url: `${base}/admin/projects/${inv.project_id}` },
      }),
    ),
  );
}

/* ---------------- leads ---------------- */

export async function notifyNewLead(leadId: number) {
  const lead = await get<Lead>("SELECT * FROM leads WHERE id = ?", leadId);
  if (!lead) return;
  const base = await appUrl();
  const facts = [lead.project_type, lead.budget, lead.timeline].filter(Boolean).join(" · ");
  queueEmails([
    ...(await studioRecipients()).map((to) =>
      renderEmail({
        to,
        subject: `New brief ${leadCode(lead.id)} from ${lead.name}${lead.company ? ` (${lead.company})` : ""}`,
        heading: `New brief from ${lead.name}`,
        paragraphs: [`${lead.email}${facts ? ` · ${facts}` : ""}`],
        quote: lead.details,
        cta: { label: "Open leads", url: `${base}/admin/leads` },
      }),
    ),
    // Goes to an unverified address typed into a public form, so it contains none of the
    // visitor's text (not even their name). The form can't be used to send someone else spam.
    renderEmail({
      to: lead.email,
      subject: `We got your brief (${leadCode(lead.id)})`,
      heading: "Your brief is in",
      paragraphs: [
        "Hi there,",
        `Thanks for sending us your project. Your reference is ${leadCode(lead.id)}.`,
        "We'll reply within one business day with questions or a time to talk.",
      ],
    }),
  ]);
}

/* ---------------- setup ---------------- */

/** Weekly while the Brevo API key is close to its expiry date (see the brevo-keepalive schedule). */
export async function notifyBrevoKeyExpiring(daysLeft: number, expires: Date) {
  const when = expires.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const base = await appUrl();
  const heading = daysLeft > 0 ? `Email stops in ${daysLeft} day${daysLeft === 1 ? "" : "s"}` : "Email has stopped";
  for (const to of await studioRecipients()) {
    await sendEmail(
      renderEmail({
        to,
        subject: `${heading}: renew the Brevo API key`,
        heading,
        paragraphs: [
          `The Brevo API key the site sends email with ${daysLeft > 0 ? "expires" : "expired"} on ${when}. After that, client emails are only kept on the Outbox page.`,
          "In Brevo: Settings → SMTP & API → API Keys → Generate a new API key (Transactional email: All). Then put it in Vercel as BREVO_API_KEY, set BREVO_KEY_EXPIRES to the new expiry date, and redeploy.",
        ],
        cta: { label: "Open the Outbox", url: `${base}/admin/outbox` },
      }),
    );
  }
}
