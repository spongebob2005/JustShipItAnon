import { after } from "next/server";
import { brevoAccount, emailFrom, emailMode, gmailAccount } from "./config";
import { get, run } from "./db";
import { volumeWarningDue } from "./email-volume";
import { mentionsPlatform, plainName } from "./names";

/**
 * `secret`: a sign-in or password link inside the message. The copy kept in the emails table has it
 * blanked out once the message has really gone out, so the database never holds working links.
 */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  secret?: string;
  /** Send it even to a suspended account. Everything else stops while one is suspended. */
  evenIfSuspended?: boolean;
  /** Who replies go to (the other person on the project). Without it, replies go to the platform's sender. */
  replyTo?: { email: string; name: string };
  /** Shown as "<fromName> via JustShipItAnon"; the address stays the platform's verified sender. */
  fromName?: string;
};

const PLATFORM = "JustShipItAnon";

/**
 * A chosen name made safe for an email header: normalised, without hidden or right-to-left characters
 * or anything that could break out of the header. Empty when it would pass for the platform itself.
 */
const headerName = (name?: string) => {
  const clean = plainName(name ?? "").replace(/[\r\n"<>,;:\\@]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return clean && !mentionsPlatform(clean) ? clean : "";
};

/** The sender name people see. A developer's name never stands alone, so nobody can send as "Your Bank" from our address. */
export function senderName(fromName?: string) {
  const clean = headerName(fromName);
  return clean ? `${clean} via ${PLATFORM}` : PLATFORM;
}

/** Replies keep the platform sender when the address is missing or doesn't look like a single plain address. */
const replyAddress = (r?: { email: string; name: string }) =>
  r && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(r.email) ? { email: r.email, name: headerName(r.name) } : null;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * Brand email layout. `paragraphs` are plain text (escaped here); `quote` is optional user text
 * shown as a block quote; `cta` is a single button.
 */
export function renderEmail(opts: {
  to: string;
  subject: string;
  heading: string;
  paragraphs: string[];
  quote?: string | null;
  cta?: { label: string; url: string };
  replyTo?: { email: string; name: string } | null;
  fromName?: string;
}): EmailMessage {
  const { to, subject, heading, paragraphs, quote, cta, replyTo, fromName } = opts;
  const text = [
    heading,
    "",
    ...paragraphs,
    ...(quote ? ["", ...quote.split("\n").map((l) => `> ${l}`)] : []),
    ...(cta ? ["", `${cta.label}: ${cta.url}`] : []),
    "",
    "— JustShipItAnon",
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#f2eee4;font-family:Arial,Helvetica,sans-serif;color:#141311">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2eee4;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fbf9f4;border:2px solid #141311">
<tr><td style="padding:18px 24px;border-bottom:2px solid #141311;font-weight:800;letter-spacing:.02em;font-size:15px">JUSTSHIPIT<span style="color:#ff4f00">/</span>ANON</td></tr>
<tr><td style="padding:28px 24px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;text-transform:uppercase">${esc(heading)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#3b3833">${esc(p)}</p>`).join("")}
${quote ? `<blockquote style="margin:16px 0;padding:10px 14px;border-left:4px solid #ff4f00;background:#f2eee4;font-size:14px;line-height:1.5;white-space:pre-line">${esc(quote)}</blockquote>` : ""}
${cta ? `<p style="margin:22px 0 4px"><a href="${esc(cta.url)}" style="display:inline-block;background:#ff4f00;color:#141311;text-decoration:none;font-weight:700;font-size:15px;padding:12px 20px;border:2px solid #141311">${esc(cta.label)} &rarr;</a></p>` : ""}
</td></tr>
<tr><td style="padding:14px 24px;border-top:2px solid #141311;font-size:12px;color:#77716a">Sent by JustShipItAnon.</td></tr>
</table></td></tr></table></body></html>`;

  return { to, subject, text, html, ...(replyTo ? { replyTo } : {}), ...(fromName ? { fromName } : {}) };
}

/** Sends now (or records it in the outbox when no provider is configured). Never throws. */
export async function sendEmail(msg: EmailMessage): Promise<void> {
  if (!msg.evenIfSuspended && (await get("SELECT 1 AS ok FROM users WHERE email = ? AND suspended_at IS NOT NULL", msg.to).catch(() => undefined))) return;
  // Outbox mode delivers nothing (local runs and tests), so there the stored copy is the only copy.
  const kept = (body: string, status: string) => (msg.secret && status !== "logged" ? body.split(msg.secret).join("[link removed]") : body);
  const record = (status: "sent" | "logged" | "failed", error: string | null = null) =>
    run(
      "INSERT INTO emails (to_email, subject, body_text, body_html, status, error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      msg.to, msg.subject, kept(msg.text, status), kept(msg.html, status), status, error, Date.now(),
    ).catch((e) => console.error("[email] could not record in the outbox:", e instanceof Error ? e.message : e));

  if (emailMode() === "outbox") {
    await record("logged");
    // `npm run dev` with no email service: print it, so sign-up and reset links can be followed locally.
    if (process.env.NODE_ENV === "development") console.info(`\n[email, not sent] To: ${msg.to}\nSubject: ${msg.subject}\n\n${msg.text}\n`);
    return;
  }
  try {
    const mode = emailMode();
    if (mode === "gmail") await sendWithGmail(msg);
    else if (mode === "brevo") await sendWithBrevo(msg);
    else await sendWithResend(msg);
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("[email] send failed:", error);
    await record("failed", error);
    return;
  }
  await record("sent");
  if (emailMode() === "brevo") await warnAboutVolume().catch((e) => console.error("[email] volume check failed:", e instanceof Error ? e.message : e));
}

/** Imported when needed: notify.ts itself sends through this file. */
async function warnAboutVolume() {
  if (await volumeWarningDue()) await (await import("./notify")).notifyEmailVolume();
}

async function sendWithResend(msg: EmailMessage) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: withName(emailFrom(), msg.fromName),
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      ...(replyAddress(msg.replyTo) ? { reply_to: [replyAddress(msg.replyTo)!.email] } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/**
 * Brevo's transactional API. It takes one body type per request, so only the HTML goes (Brevo derives
 * the plain-text part). Replies go to the other person on the project when known, else the verified sender.
 */
async function sendWithBrevo(msg: EmailMessage) {
  const account = brevoAccount();
  if (!account) throw new Error("BREVO_API_KEY and BREVO_SENDER are not both set");
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": account.apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: senderName(msg.fromName), email: account.sender },
      replyTo: replyAddress(msg.replyTo) ?? { email: account.sender, name: PLATFORM },
      to: [{ email: msg.to }],
      subject: msg.subject,
      htmlContent: msg.html,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/**
 * An authenticated read with the Brevo key (sending stats). Brevo disables keys left unused for 90
 * days; the weekly schedule calls this so a quiet spell with no emails can't switch sending off.
 * Throws if Brevo refuses the key, so the failure shows in the schedule's run history.
 */
export async function pingBrevo() {
  const account = brevoAccount();
  if (!account) throw new Error("BREVO_API_KEY and BREVO_SENDER are not both set");
  const res = await fetch("https://api.brevo.com/v3/smtp/statistics/aggregatedReport", {
    headers: { "api-key": account.apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

// One SMTP transport per server instance, made on first send (nodemailer is only loaded in Gmail mode).
let gmailTransport: import("nodemailer").Transporter | null = null;

/** Gmail's SMTP server with an app password. Short timeouts, so a stuck connection can't hold a function open. */
async function sendWithGmail(msg: EmailMessage) {
  const account = gmailAccount();
  if (!account) throw new Error("GMAIL_ADDRESS and GMAIL_APP_PASSWORD are not both set");
  if (!gmailTransport) {
    const nodemailer = await import("nodemailer");
    gmailTransport = nodemailer.createTransport({
      service: "gmail",
      auth: account,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  const reply = replyAddress(msg.replyTo);
  const info = await gmailTransport.sendMail({
    from: withName(emailFrom(), msg.fromName),
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
    ...(reply ? { replyTo: { name: reply.name, address: reply.email } } : {}),
  });
  if (info.rejected?.length) throw new Error(`Gmail refused the recipient ${msg.to}`);
}

/** "Name <address>" with the display name swapped for senderName(fromName). */
function withName(from: string, fromName?: string) {
  if (!fromName) return from;
  const address = from.match(/<([^>]+)>/)?.[1] ?? from.trim();
  return `"${senderName(fromName)}" <${address}>`;
}

/** Queue emails to go out after the response, so clicks never wait on the email provider. */
export function queueEmails(messages: EmailMessage[]) {
  if (messages.length === 0) return;
  after(async () => {
    for (const m of messages) await sendEmail(m);
  });
}
