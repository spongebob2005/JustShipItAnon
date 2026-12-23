/**
 * Who gets emailed when something happens. Every function looks up what it needs,
 * builds the messages, and queues them to send after the response.
 *
 * Each project's emails go between its client and its developer.
 */
import { EMAIL_DAILY_LIMIT, EMAIL_WARN_AT } from "./email-volume";
import { site } from "@/content/site";
import { appUrl } from "./config";
import { get } from "./db";
import { queueEmails, renderEmail, sendEmail, type EmailMessage } from "./email";
import { day, invoiceCode, money, projectCode } from "./format";
import type { NoticeKind } from "./notices";
import type { Invoice } from "./types";

type ProjectInfo = {
  id: number;
  name: string;
  client_name: string;
  client_email: string;
  client_company: string | null;
  developer_name: string;
  /** Where emails for the developer go: their sign-in address, which is confirmed. */
  developer_email: string;
  /** The developer's confirmed contact email from Account → Invoice details; never their sign-in email. */
  developer_contact: string | null;
};

/** Sender name and Reply-To for an email to the client: it comes from the developer. */
const fromDeveloper = (p: ProjectInfo) => ({
  fromName: p.developer_name,
  replyTo: p.developer_contact ? { email: p.developer_contact, name: p.developer_name } : null,
});

/** Sender name and Reply-To for an email to the developer: it comes from the client (a confirmed address). */
const fromClient = (p: ProjectInfo) => ({
  fromName: p.client_name,
  replyTo: { email: p.client_email, name: p.client_name },
});

const projectInfo = (projectId: number) =>
  get<ProjectInfo>(
    `SELECT p.id, p.name, u.name AS client_name, u.email AS client_email, u.company AS client_company,
            COALESCE(dv.business_name, dv.name) AS developer_name, dv.email AS developer_email,
            dv.contact_email AS developer_contact
       FROM projects p JOIN users u ON u.id = p.client_id JOIN users dv ON dv.id = p.developer_id WHERE p.id = ?`,
    projectId,
  );

/** The person who runs the site (not any developer): OPERATOR_EMAIL, comma-separated. Site problems only. */
function operatorRecipients(): string[] {
  return (process.env.OPERATOR_EMAIL ?? process.env.STUDIO_NOTIFY_EMAIL ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

const firstName = (name: string) => name.split(" ")[0];

/* ---------------- project requests ---------------- */

/** A client asked this developer to take on a project. */
export async function notifyRequestReceived(requestId: number) {
  const r = await get<{ name: string; details: string; client_name: string; client_email: string; developer_name: string; developer_email: string }>(
    `SELECT r.name, r.details, u.name AS client_name, u.email AS client_email, dv.name AS developer_name, dv.email AS developer_email
       FROM project_requests r JOIN users u ON u.id = r.client_id JOIN users dv ON dv.id = r.developer_id WHERE r.id = ?`,
    requestId,
  );
  if (!r) return;
  const base = await appUrl();
  queueEmails([
    renderEmail({
      to: r.developer_email,
      subject: `New project request: ${r.name}`,
      heading: "New project request",
      paragraphs: [
        `Hi ${firstName(r.developer_name)},`,
        `${r.client_name} (${r.client_email}) found your page and would like you to take on "${r.name}". Accept or decline it within 14 days. You can reply to this email to ask them something first.`,
      ],
      quote: r.details.length > 500 ? `${r.details.slice(0, 500)}…` : r.details,
      cta: { label: "See the request", url: `${base}/studio/requests` },
      fromName: r.client_name,
      replyTo: { email: r.client_email, name: r.client_name },
    }),
  ]);
}

/**
 * Tells the client their request was accepted, declined or ran out of time. `wait`: send before
 * returning, for the daily job, rather than after the reply to a visitor.
 */
export async function notifyRequestAnswered(requestId: number, wait = false) {
  const r = await get<{ name: string; status: string; note: string | null; project_id: number | null; client_name: string; client_email: string; developer_name: string; developer_contact: string | null }>(
    `SELECT r.name, r.status, r.note, r.project_id, u.name AS client_name, u.email AS client_email,
            COALESCE(dv.business_name, dv.name) AS developer_name, dv.contact_email AS developer_contact
       FROM project_requests r JOIN users u ON u.id = r.client_id JOIN users dv ON dv.id = r.developer_id WHERE r.id = ?`,
    requestId,
  );
  if (!r) return;
  const base = await appUrl();
  const said = {
    accepted: { heading: "Your request was accepted", body: `${r.developer_name} accepted "${r.name}". It has its own page now, where you can follow the work, send messages and find invoices.` },
    declined: { heading: "Your request was declined", body: `${r.developer_name} can't take on "${r.name}". Your brief is kept, so you can send it to another developer.` },
    expired: { heading: "Your request ran out of time", body: `${r.developer_name} didn't answer "${r.name}" in time. Your brief is kept, so you can send it to another developer.` },
  }[r.status];
  if (!said) return;
  const email = renderEmail({
    to: r.client_email,
    subject: `${said.heading}: ${r.name}`,
    heading: said.heading,
    paragraphs: [`Hi ${firstName(r.client_name)},`, said.body],
    quote: r.note,
    cta: r.project_id ? { label: "Open the project", url: `${base}/portal/projects/${r.project_id}` } : { label: "Open your portal", url: `${base}/portal` },
    fromName: r.developer_name,
    replyTo: r.developer_contact ? { email: r.developer_contact, name: r.developer_name } : null,
  });
  if (wait) await sendEmail(email);
  else queueEmails([email]);
}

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
        `${p.developer_name} just shipped a new deliverable on ${p.name} (${projectCode(p.id)}). Take a look, then approve it or request changes from your project page.`,
      ],
      quote: notes || null,
      cta: { label: "Review it", url: `${base}/portal/projects/${p.id}` },
      ...fromDeveloper(p),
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
  queueEmails([
    renderEmail({
      to: p.developer_email,
      subject: `${approved ? "Approved" : "Changes requested"}: ${title} v${version} · ${p.name}`,
      heading: approved ? `${title} v${version} was approved` : `Changes requested on ${title} v${version}`,
      paragraphs: [
        `${reviewer} (${p.client_company ?? p.client_name}) ${approved ? "approved" : "requested changes on"} ${title} v${version} in ${p.name}.`,
      ],
      quote: note || null,
      cta: { label: "Open the project", url: `${base}/studio/projects/${p.id}` },
      ...fromClient(p),
    }),
  ]);
}

/* ---------------- messages ---------------- */

/** A message went into a project's thread: email the other side. */
export async function notifyMessage(projectId: number, byDeveloper: boolean, authorName: string, body: string) {
  const p = await projectInfo(projectId);
  if (!p) return;
  const base = await appUrl();
  queueEmails([
    renderEmail({
      to: byDeveloper ? p.client_email : p.developer_email,
      subject: `New message on ${p.name}`,
      heading: `${authorName} sent a message`,
      paragraphs: [`On ${p.name} (${projectCode(p.id)}):`],
      quote: body,
      cta: { label: "Reply", url: `${base}/${byDeveloper ? "portal" : "studio"}/projects/${p.id}` },
      ...(byDeveloper ? fromDeveloper(p) : fromClient(p)),
    }),
  ]);
}

/* ---------------- invoices ---------------- */

type InvoiceInfo = Invoice & ProjectInfo & { project_id: number };
const invoiceInfo = (invoiceId: number) =>
  get<InvoiceInfo>(
    `SELECT i.*, p.name, u.name AS client_name, u.email AS client_email, u.company AS client_company,
            COALESCE(dv.business_name, dv.name) AS developer_name, dv.email AS developer_email,
            dv.contact_email AS developer_contact
       FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users u ON u.id = p.client_id JOIN users dv ON dv.id = p.developer_id
      WHERE i.id = ?`,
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
        `${inv.developer_name} sent you an invoice for ${money(inv.amount_cents)} on ${inv.name}${inv.due_date ? `, due ${day(inv.due_date)}` : ""}.`,
        "The invoice page says how to pay, and you can print it from there.",
      ],
      cta: { label: "View invoice", url: `${base}/invoices/${inv.id}` },
      ...fromDeveloper(inv),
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
        `${inv.developer_name} has received your ${money(inv.amount_cents)} for ${inv.title} on ${inv.name}. Your receipt is the invoice page below, marked paid.`,
      ],
      cta: { label: "View receipt", url: `${base}/invoices/${inv.id}` },
      ...fromDeveloper(inv),
    }),
  ];
  if (via === "online") {
    messages.push(
      renderEmail({
        to: inv.developer_email,
        subject: `Paid online: ${money(inv.amount_cents)} from ${inv.client_company ?? inv.client_name}`,
        heading: `${code} was paid online`,
        paragraphs: [`${inv.client_company ?? inv.client_name} paid ${money(inv.amount_cents)} for ${inv.title} (${inv.name}) by card.`],
        cta: { label: "Open the project", url: `${base}/studio/projects/${inv.project_id}` },
      }),
    );
  }
  queueEmails(messages);
}

/** The client paid an invoice that was already paid: tell the developer so they refund it. */
export async function notifyDuplicatePayment(invoiceId: number, paymentId: string, amountCents: number) {
  const inv = await invoiceInfo(invoiceId);
  if (!inv) return;
  const base = await appUrl();
  const code = invoiceCode(inv.id, inv.created_at);
  queueEmails(
    [inv.developer_email].map((to) =>
      renderEmail({
        to,
        subject: `Refund needed: ${code} was paid twice`,
        heading: `${code} was paid twice`,
        paragraphs: [
          `${inv.client_company ?? inv.client_name} made a second payment of ${money(amountCents)} for ${inv.title} (${inv.name}), which was already paid.`,
          `Refund Dodo payment ${paymentId} from the Dodo Payments dashboard.`,
        ],
        cta: { label: "Open the project", url: `${base}/studio/projects/${inv.project_id}` },
      }),
    ),
  );
}

/** A reminder for an unpaid invoice (lib/reminders.ts). Sent now, not after a response: a schedule has none. */
export async function sendInvoiceReminder(invoiceId: number, daysLate: number) {
  const inv = await invoiceInfo(invoiceId);
  if (!inv) return;
  const code = invoiceCode(inv.id, inv.created_at);
  await sendEmail(
    renderEmail({
      to: inv.client_email,
      subject: daysLate > 0 ? `Reminder: ${code} is ${daysLate} days overdue` : `Reminder: ${code} is due today`,
      heading: daysLate > 0 ? `${inv.title} is overdue` : `${inv.title} is due today`,
      paragraphs: [
        `Hi ${firstName(inv.client_name)},`,
        `A reminder that ${inv.developer_name}'s invoice for ${money(inv.amount_cents)} on ${inv.name} ${daysLate > 0 ? "was" : "is"} due ${day(inv.due_date)}.`,
        `Already paid? Let ${inv.developer_name} know, so they can mark it paid.`,
      ],
      cta: { label: "View invoice", url: `${await appUrl()}/invoices/${inv.id}` },
      ...fromDeveloper(inv),
    }),
  );
}

/* ---------------- setup ---------------- */

/** One person is paying for Pro twice (two checkouts finished): someone has to cancel and refund one. */
export async function notifyDoubleSubscription(userId: number, subscriptionId: string) {
  for (const to of operatorRecipients()) {
    await sendEmail(
      renderEmail({
        to,
        subject: "Refund needed: two Pro subscriptions on one account",
        heading: "Two Pro subscriptions on one account",
        paragraphs: [`Account ${userId} now has a second active Pro subscription, ${subscriptionId}. Cancel and refund it in the Dodo Payments dashboard.`],
      }),
    );
  }
}

/** Someone reported a page or a request. Only the first about an account is emailed (reports.ts). */
export async function notifyReport(reportId: number) {
  const r = await get<{ reason: string; details: string; request_id: number | null; copy: string; user_id: number }>(
    "SELECT reason, details, request_id, copy, user_id FROM reports WHERE id = ?", reportId,
  );
  if (!r) return;
  const { name, handle } = JSON.parse(r.copy) as { name: string; handle?: string };
  const what = r.request_id ? `the project request "${name}" from account ${r.user_id}` : `${name}'s page, /d/${handle}`;
  queueEmails(
    operatorRecipients().map((to) =>
      renderEmail({
        to,
        subject: r.request_id ? "A project request was reported" : `A page was reported: /d/${handle}`,
        heading: r.request_id ? "A project request was reported" : "A page was reported",
        paragraphs: [`Someone reported ${what}. Reason given: ${r.reason}.`, "Until this report is closed, more reports about the same account won't be emailed."],
        quote: r.details || null,
      }),
    ),
  );
}

/** Reports past the day's email limit, together in one email. */
export async function notifyReportsWaiting(count: number) {
  for (const to of operatorRecipients()) {
    const heading = `${count} report${count === 1 ? "" : "s"} waiting`;
    await sendEmail(renderEmail({ to, subject: heading, heading, paragraphs: [`${heading} that you haven't had an email about.`] }));
  }
}

/** Tells someone their page or account was hidden, suspended or restored, and how to reply. */
export async function sendAccountNotice(userId: number, kind: NoticeKind, reason: string | null) {
  const u = await get<{ name: string; email: string }>("SELECT name, email FROM users WHERE id = ?", userId);
  if (!u) return;
  const said = {
    page_hidden: { heading: "Your public page was taken down", body: "Your JustShipItAnon page is offline and can't be switched back on for now. Your projects and clients aren't affected." },
    page_restored: { heading: "Your public page is back", body: "Your JustShipItAnon page can be seen again, if you have it switched on." },
    suspended: { heading: "Your account is suspended", body: "You can't sign in to JustShipItAnon for now, and your public page is offline. People you work with can still see your shared projects and invoices." },
    restored: { heading: "Your account is back", body: "You can sign in to JustShipItAnon again." },
  }[kind];
  if (!said) return;
  const down = kind === "page_hidden" || kind === "suspended";
  const email = renderEmail({
    to: u.email,
    subject: said.heading,
    heading: said.heading,
    paragraphs: [`Hi ${firstName(u.name)},`, said.body, ...(down ? [`If you think this is a mistake, write to ${site.email}.`] : [])],
    quote: down ? reason : null,
    replyTo: { email: site.email, name: site.name },
  });
  await sendEmail({ ...email, evenIfSuspended: true });
}

/** The site is close to the most emails its free plan sends in a day (see email-volume.ts). */
export async function notifyEmailVolume() {
  for (const to of operatorRecipients()) {
    await sendEmail(
      renderEmail({
        to,
        subject: "The site is close to its daily email limit",
        heading: "Close to the daily email limit",
        paragraphs: [
          `At least ${EMAIL_WARN_AT} emails went out in the last 24 hours. Brevo's free plan stops at ${EMAIL_DAILY_LIMIT} a day.`,
          "Beyond that, nothing arrives until the next day, sign-up and password links included. Signing up with Google still works. If this keeps happening, it's time for a bigger Brevo plan.",
        ],
      }),
    );
  }
}

/** Weekly while the Brevo API key is close to its expiry date (see the brevo-keepalive schedule). */
export async function notifyBrevoKeyExpiring(daysLeft: number, expires: Date) {
  const when = expires.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const heading = daysLeft > 0 ? `Email stops in ${daysLeft} day${daysLeft === 1 ? "" : "s"}` : "Email has stopped";
  for (const to of operatorRecipients()) {
    await sendEmail(
      renderEmail({
        to,
        subject: `${heading}: renew the Brevo API key`,
        heading,
        paragraphs: [
          `The Brevo API key the site sends email with ${daysLeft > 0 ? "expires" : "expired"} on ${when}. After that, emails are only kept in the database's emails table.`,
          "In Brevo: Settings → SMTP & API → API Keys → Generate a new API key (Transactional email: All). Then put it in Vercel as BREVO_API_KEY, set BREVO_KEY_EXPIRES to the new expiry date, and redeploy.",
        ],
      }),
    );
  }
}
