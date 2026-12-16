import { handleSchedule } from "@vercel/schedules";
import { BREVO_KEY_WARN_DAYS, brevoKeyExpiry, daysUntil, emailMode } from "@/lib/config";
import { pingBrevo } from "@/lib/email";
import { notifyBrevoKeyExpiring } from "@/lib/notify";

/**
 * Weekly, from the "brevo-keepalive" schedule in vercel.json. A private function: only Vercel's
 * scheduler can invoke it, and handleSchedule answers 400 to anything that isn't a schedule event.
 *
 * - Uses the Brevo key once, so 90 days without client emails can't get it disabled for inactivity.
 * - From BREVO_KEY_WARN_DAYS before BREVO_KEY_EXPIRES, emails the studio to make a new key.
 * A refused key throws, which shows as a failed run in the project's Schedules history.
 */
export const POST = handleSchedule(async () => {
  if (emailMode() !== "brevo") return;
  const expires = brevoKeyExpiry();
  const left = expires ? daysUntil(expires) : null;
  if (expires && left !== null && left <= BREVO_KEY_WARN_DAYS) await notifyBrevoKeyExpiring(left, expires);
  await pingBrevo();
});
