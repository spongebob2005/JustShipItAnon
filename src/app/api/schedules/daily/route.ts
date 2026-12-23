import { handleSchedule } from "@vercel/schedules";
import { sendInvoiceReminders } from "@/lib/reminders";
import { expireRequests } from "@/lib/requests";
import { syncOverdueSubscriptions } from "@/lib/subscriptions";

/**
 * Every morning, from the "daily" schedule in vercel.json. A private function: only Vercel's scheduler
 * can invoke it. Closes project requests nobody answered, then re-checks subscriptions before the
 * reminders, so those only go out for developers still on Pro (both do nothing while paid plans are off).
 */
export const POST = handleSchedule(async () => {
  // A failure here mustn't stop the paid-plan jobs, but it should still show up as a failed run.
  const failed = await expireRequests().then(() => null, (e: unknown) => ({ e }));
  await syncOverdueSubscriptions();
  await sendInvoiceReminders();
  if (failed) throw failed.e;
});
