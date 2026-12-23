import { all } from "./db";
import { sendAccountNotice } from "./notify";

export type NoticeKind = "page_hidden" | "page_restored" | "suspended" | "restored";

/** Daily: emails people whose page or account was hidden, suspended or restored since the last run. */
export async function sendNotices(now = Date.now()): Promise<void> {
  // A notice is returned only to the run that marked it, so two at once never send it twice.
  const due = await all<{ user_id: number; kind: NoticeKind; reason: string | null }>(
    `UPDATE account_notices SET sent_at = ? WHERE id IN (SELECT id FROM account_notices WHERE sent_at IS NULL AND cancelled_at IS NULL ORDER BY id LIMIT 100)
        AND sent_at IS NULL RETURNING user_id, kind, reason`,
    now,
  );
  for (const n of due) await sendAccountNotice(n.user_id, n.kind, n.reason);
}
