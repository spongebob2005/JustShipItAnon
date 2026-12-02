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

/** "resend" sends real email; "outbox" only records it on /admin/outbox. */
export const emailMode = (): "resend" | "outbox" => (process.env.RESEND_API_KEY ? "resend" : "outbox");

export const emailFrom = () => process.env.EMAIL_FROM ?? "JustShipItAnon <onboarding@resend.dev>";
