import { headers } from "next/headers";

/**
 * Absolute base URL for links in emails and payment redirects.
 * Production always uses APP_URL (the server refuses to start without it, see instrumentation.ts):
 * request headers can be spoofed, which would let anyone plant their own domain in our emails.
 * In development only, it falls back to the request's Host so `npm run dev` works out of the box.
 */
export async function appUrl(): Promise<string> {
  const fixed = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (fixed) return fixed;
  if (process.env.NODE_ENV === "production") throw new Error("APP_URL must be set in production.");
  const host = (await headers()).get("host") ?? "localhost:3000";
  return `http://${host}`;
}

export const currency = () => (process.env.CURRENCY ?? "USD").toUpperCase();

/** Online payments (Dodo Payments) are on when an API key and the invoice product are both set. */
export const paymentsEnabled = () => Boolean(process.env.DODO_PAYMENTS_API_KEY && process.env.DODO_PAYMENTS_PRODUCT_ID);

/**
 * Dodo products that count as Pro. DODO_PRO_PRODUCT_ID can list several, separated by commas: the first
 * is the one sold now, the rest are earlier ones (after a price change) whose subscribers keep Pro.
 */
export const proProducts = () => (process.env.DODO_PRO_PRODUCT_ID ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/**
 * Paid plans (Pro) are on when Dodo can sell the Pro subscription and report back about it. With them
 * off, everyone has everything that's free and nothing about plans shows. Test cards must never buy Pro
 * on the real site, so production needs live mode; PLANS_ALLOW_TEST_MODE=1 is for staging only.
 * (DODO_PAYMENTS_ALLOW_TEST_MODE doesn't count: it was set for the old invoice checkout.)
 */
export const plansEnabled = () =>
  Boolean(process.env.DODO_PAYMENTS_API_KEY && process.env.DODO_PAYMENTS_WEBHOOK_KEY && proProducts().length) &&
  (process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" || process.env.NODE_ENV !== "production" || process.env.PLANS_ALLOW_TEST_MODE === "1");

/** The public list of developers at /developers. While off, that address is a 404 and nothing links to it. */
export const directoryEnabled = () => process.env.DIRECTORY_ENABLED === "1";

/**
 * A Gmail account the app sends from, with a Google app password (needs 2-Step Verification on that
 * account). For running without a domain of your own; Resend needs a verified domain. Google shows
 * app passwords in groups of four ("abcd efgh ijkl mnop"), so spaces are dropped.
 */
export const gmailAccount = () => {
  const user = process.env.GMAIL_ADDRESS?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  return user && pass ? { user, pass } : null;
};

/**
 * Brevo's free plan (300 emails a day) with no domain: BREVO_SENDER is an address verified in Brevo
 * (Senders). Brevo swaps a free-mail sender like @gmail.com for one of its own addresses so the email
 * passes Gmail/Yahoo checks, so replies are pointed back at BREVO_SENDER.
 */
export const brevoAccount = () => {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const sender = process.env.BREVO_SENDER?.trim();
  return apiKey && sender ? { apiKey, sender } : null;
};

/**
 * BREVO_KEY_EXPIRES (YYYY-MM-DD): the expiry date chosen when the Brevo API key was made. Brevo keys
 * stop working on that date, so the studio is reminded beforehand (weekly check + Outbox page).
 */
export const brevoKeyExpiry = (): Date | null => {
  const v = process.env.BREVO_KEY_EXPIRES?.trim();
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Start reminding this many days before the Brevo key expires. */
export const BREVO_KEY_WARN_DAYS = 30;

export const daysUntil = (d: Date) => Math.ceil((d.getTime() - Date.now()) / 86_400_000);

/**
 * How email goes out: "resend" (RESEND_API_KEY, needs a verified domain), "gmail" (GMAIL_ADDRESS and
 * GMAIL_APP_PASSWORD), "brevo" (BREVO_API_KEY and BREVO_SENDER), or "outbox", which only records it in
 * the emails table. When several are set, the first in that order wins.
 */
export const emailMode = (): "resend" | "gmail" | "brevo" | "outbox" =>
  process.env.RESEND_API_KEY ? "resend" : gmailAccount() ? "gmail" : brevoAccount() ? "brevo" : "outbox";

/** Gmail only sends as the signed-in account, so in Gmail mode the sender is always that address. */
export const emailFrom = () => {
  const gmail = emailMode() === "gmail" ? gmailAccount() : null;
  if (gmail) return `JustShipItAnon <${gmail.user}>`;
  return process.env.EMAIL_FROM ?? "JustShipItAnon <onboarding@resend.dev>";
};
