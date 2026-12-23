import { get } from "./db";
import { consume } from "./rate-limit";

const DAY = 86_400_000;
/** Brevo's free plan sends this many a day, then refuses the rest. */
export const EMAIL_DAILY_LIMIT = 300;
export const EMAIL_WARN_AT = 200;

/** Have so many emails gone out in the last 24 hours that the operator should know? True at most once a day. */
export async function volumeWarningDue(now = Date.now()): Promise<boolean> {
  const sent = await get<{ n: number }>("SELECT COUNT(*) AS n FROM emails WHERE created_at > ? AND status = 'sent'", now - DAY);
  if ((sent?.n ?? 0) < EMAIL_WARN_AT) return false;
  return (await consume([["email:volume-warning", { limit: 1, windowMs: DAY }]])) === 0;
}
