import { plansEnabled } from "./config";
import { all, run } from "./db";
import { sendInvoiceReminder } from "./notify";
import { PRO_STATUSES } from "./plans";

/** Days past the due date that a reminder goes out: on the day, then three more times. */
export const REMINDER_DAYS = [0, 3, 7, 14] as const;
/** Most reminders in one daily run, so they can't use up the email service's daily allowance. The rest go the next day. */
const MAX_PER_RUN = 150;
const DAY = 86_400_000;

/**
 * Emails clients about unpaid invoices, for Pro developers who switched reminders on. One email per
 * invoice at most per run, for the latest stage reached: switching this on with an invoice already
 * weeks late sends one reminder, not four. The stage is claimed before sending, so two runs at once
 * (or a retried one) can't both email the client.
 */
export async function sendInvoiceReminders(now = Date.now()): Promise<number> {
  if (!plansEnabled()) return 0;
  const today = new Date(now).toISOString().slice(0, 10);
  const due = await all<{ id: number; due_date: string; reminder_stage: number }>(
    `SELECT i.id, i.due_date, i.reminder_stage
       FROM invoices i JOIN projects p ON p.id = i.project_id JOIN users dv ON dv.id = p.developer_id
      WHERE i.status = 'sent' AND i.due_date <= ? AND i.reminder_stage < ? AND i.created_at < ? AND dv.invoice_reminders = 1 AND dv.suspended_at IS NULL
        AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = dv.id AND s.status IN ${PRO_STATUSES})
      ORDER BY i.due_date DESC`,
    today, REMINDER_DAYS[REMINDER_DAYS.length - 1], now - DAY,
  );
  let sent = 0;
  for (const inv of due) {
    if (sent >= MAX_PER_RUN) break;
    const late = Math.round((Date.parse(today) - Date.parse(inv.due_date)) / DAY);
    const stage = REMINDER_DAYS.findLast((d) => d <= late);
    if (stage === undefined || stage <= inv.reminder_stage) continue;
    const { changes } = await run("UPDATE invoices SET reminder_stage = ? WHERE id = ? AND status = 'sent' AND reminder_stage < ?", stage, inv.id, stage);
    if (!changes) continue;
    await sendInvoiceReminder(inv.id, late);
    sent++;
  }
  return sent;
}
