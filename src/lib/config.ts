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
 * How email goes out: "resend" (RESEND_API_KEY, needs a verified domain), "gmail" (GMAIL_ADDRESS and
 * GMAIL_APP_PASSWORD), or "outbox", which only records it on /admin/outbox. Resend wins if both are set.
 */
export const emailMode = (): "resend" | "gmail" | "outbox" =>
  process.env.RESEND_API_KEY ? "resend" : gmailAccount() ? "gmail" : "outbox";

/** Gmail only sends as the signed-in account, so in Gmail mode the sender is always that address. */
export const emailFrom = () => {
  const gmail = emailMode() === "gmail" ? gmailAccount() : null;
  if (gmail) return `JustShipItAnon <${gmail.user}>`;
  return process.env.EMAIL_FROM ?? "JustShipItAnon <onboarding@resend.dev>";
};
