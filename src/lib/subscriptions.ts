import crypto from "node:crypto";
import DodoPayments from "dodopayments";
import { plansEnabled, proProducts } from "./config";
import { all, get, run } from "./db";
import { notifyDoubleSubscription } from "./notify";
import { dodo } from "./payments";
import { PRO_STATUSES } from "./plans";

export type Subscription = {
  subscription_id: string;
  user_id: number;
  customer_id: string;
  status: string;
  period_ends_at: number | null;
  cancel_at_period_end: number;
  created_at: number;
};

/** The developer's subscription that matters: a running one first, else the most recent. */
export const subscriptionOf = (userId: number) =>
  get<Subscription>(
    `SELECT * FROM subscriptions WHERE user_id = ? ORDER BY status IN ${PRO_STATUSES} DESC, created_at DESC LIMIT 1`,
    userId,
  );

/*
 * Which account a checkout is for travels in Dodo's metadata. Dodo's public payment links let a buyer
 * set metadata too, so it's signed: only a checkout this server opened can name an account.
 */
const signature = (userId: number) => crypto.createHmac("sha256", process.env.DODO_PAYMENTS_WEBHOOK_KEY!).update(`pro-account:${userId}`).digest("hex");
export const accountMetadata = (userId: number) => ({ user_id: String(userId), user_sig: signature(userId) });

function accountIn(metadata: Record<string, unknown> | null | undefined): number | null {
  const userId = Number(metadata?.user_id);
  if (!Number.isInteger(userId)) return null;
  const given = Buffer.from(String(metadata?.user_sig ?? ""));
  const expected = Buffer.from(signature(userId));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected) ? userId : null;
}

/**
 * Copies one subscription's current state from Dodo. Always asks Dodo rather than trusting what an
 * event or a return link says, so replayed, late or out-of-order events all end in the same place.
 * A new one counts only if it's for a Pro product and names an account we signed for. One we already
 * know always follows Dodo: if it's gone, or moved to another product, Pro ends.
 * `onlyFor` is for ids that came from a browser: someone else's subscription is left alone.
 */
export async function syncSubscription(id: string, onlyFor?: number): Promise<boolean> {
  const askedAt = Date.now();
  const known = await get<{ user_id: number; status: string }>("SELECT user_id, status FROM subscriptions WHERE subscription_id = ?", id);
  if (known && onlyFor !== undefined && known.user_id !== onlyFor) return false;
  let sub: Awaited<ReturnType<DodoPayments["subscriptions"]["retrieve"]>>;
  try {
    sub = await dodo().subscriptions.retrieve(id);
  } catch (e) {
    if (!(e instanceof DodoPayments.NotFoundError)) throw e;
    // Dodo has no such subscription (e.g. a test-mode id in live mode); retrying can't help.
    if (known) await run("UPDATE subscriptions SET status = 'expired', synced_at = ? WHERE subscription_id = ? AND synced_at <= ?", askedAt, id, askedAt);
    return false;
  }
  const isPro = proProducts().includes(sub.product_id);
  const userId = known?.user_id ?? accountIn(sub.metadata);
  if (userId === null || (!known && !isPro)) return false;
  if (onlyFor !== undefined && userId !== onlyFor) return false;
  if (!(await get("SELECT 1 AS ok FROM users WHERE id = ?", userId))) return false;

  const status = isPro ? sub.status : "expired";
  const ends = Date.parse(sub.next_billing_date);
  await run(
    `INSERT INTO subscriptions (subscription_id, user_id, customer_id, status, period_ends_at, cancel_at_period_end, synced_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (subscription_id) DO UPDATE SET
       customer_id = excluded.customer_id, status = excluded.status, period_ends_at = excluded.period_ends_at,
       cancel_at_period_end = excluded.cancel_at_period_end, synced_at = excluded.synced_at
     WHERE excluded.synced_at >= subscriptions.synced_at`,
    sub.subscription_id, userId, sub.customer.customer_id, status, Number.isNaN(ends) ? null : ends,
    sub.cancel_at_next_billing_date ? 1 : 0, askedAt, Date.parse(sub.created_at) || askedAt,
  );

  if (status === "active" && known?.status !== "active") {
    const others = await get("SELECT 1 AS ok FROM subscriptions WHERE user_id = ? AND subscription_id != ? AND status = 'active'", userId, sub.subscription_id);
    if (others) {
      console.error(`[plans] account ${userId} has a second active Pro subscription ${sub.subscription_id}; refund needed`);
      await notifyDoubleSubscription(userId, sub.subscription_id);
    }
  }
  return true;
}

/** Daily: re-checks running subscriptions whose period has passed, in case a webhook never arrived. */
export async function syncOverdueSubscriptions(now = Date.now()) {
  if (!plansEnabled()) return;
  const rows = await all<{ subscription_id: string }>(
    `SELECT subscription_id FROM subscriptions WHERE status IN ${PRO_STATUSES} AND (period_ends_at IS NULL OR period_ends_at < ?) LIMIT 200`,
    now,
  );
  for (const { subscription_id } of rows) {
    await syncSubscription(subscription_id).catch((e) => console.error(`[plans] could not re-check ${subscription_id}:`, e instanceof Error ? e.message : e));
  }
}
