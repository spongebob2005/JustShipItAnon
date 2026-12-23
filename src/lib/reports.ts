import { all, get, run, tx } from "./db";
import { notifyReport, notifyReportsWaiting } from "./notify";
import { consume, type Limit } from "./rate-limit";

/*
 * Reports about a developer's public page (from anyone) or a project request (from the developer it was
 * sent to). They only tell whoever runs the site: a report never hides anything by itself, or anyone
 * could take a page down with a few fake ones.
 */

const DAY = 86_400_000;
export const PAGE_REASONS = {
  scam: "It's a scam or fraud",
  impersonation: "It pretends to be someone else",
  stolen: "It shows work that isn't theirs",
  offensive: "It's offensive or illegal",
  other: "Something else",
} as const;
export const REQUEST_REASONS = { spam: "It's spam", scam: "It's a scam", abusive: "It's abusive", other: "Something else" } as const;

/** Past this, reports are still kept, and the daily run mentions them. */
const EMAILS_A_DAY: Limit = { limit: 10, windowMs: DAY };
const KEEP_CLOSED_MS = 365 * DAY;

export type NewReport = {
  /** The account it's about. */
  userId: number;
  requestId: number | null;
  reason: string;
  details: string;
  /** Not confirmed when it comes from the public form, so the site never writes to it. */
  email: string;
  reporterId: number | null;
  /** What was reported, as it is now: its owner may change it before anyone looks. */
  copy: object;
};

/** Stores a report. The same person reporting the same thing again adds nothing. */
export async function fileReport(r: NewReport): Promise<void> {
  const now = Date.now();
  const tell = await tx(async () => {
    const { changes, id } = await run(
      `INSERT INTO reports (user_id, request_id, reason, details, reporter_email, reporter_id, copy, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      r.userId, r.requestId, r.reason, r.details, r.email, r.reporterId, JSON.stringify(r.copy), now,
    );
    if (!changes) return null;
    // One email per account until its reports are closed, however many arrive.
    const told = await get("SELECT 1 AS ok FROM reports WHERE user_id = ? AND closed_at IS NULL AND told_at IS NOT NULL", r.userId);
    if (!told && (await consume([["report:emails", EMAILS_A_DAY]]))) return null;
    await run("UPDATE reports SET told_at = ? WHERE user_id = ? AND closed_at IS NULL", now, r.userId);
    return told ? null : id;
  });
  if (tell) await notifyReport(tell);
}

/** Daily: one email about any reports that weren't mentioned yet, and old closed reports are deleted. */
export async function dailyReports(now = Date.now()): Promise<void> {
  await run("DELETE FROM reports WHERE closed_at < ?", now - KEEP_CLOSED_MS);
  const untold = await all("UPDATE reports SET told_at = ? WHERE told_at IS NULL AND closed_at IS NULL RETURNING id", now);
  if (untold.length) await notifyReportsWaiting(untold.length);
}
