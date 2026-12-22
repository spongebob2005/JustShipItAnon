import { handleSchedule } from "@vercel/schedules";
import { sendInvoiceReminders } from "@/lib/reminders";
import { syncOverdueSubscriptions } from "@/lib/subscriptions";

/**
 * Every morning, from the "daily" schedule in vercel.json. A private function: only Vercel's scheduler
 * can invoke it. Re-checks subscriptions first, so reminders only go out for developers still on Pro.
 * Does nothing while paid plans are off.
 */
export const POST = handleSchedule(async () => {
  await syncOverdueSubscriptions();
  await sendInvoiceReminders();
});
