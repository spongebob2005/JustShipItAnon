import { plansEnabled } from "./config";
import { get, run } from "./db";
import type { ProjectStatus } from "./types";

/*
 * Free and Pro, for developers (clients are always free). Shown prices and limits live here; what is
 * actually charged is the price of the Dodo product in DODO_PRO_PRODUCT_ID, so change both together.
 */
export const PRO_PRICE = "$9";
/** How many projects a Free developer can have active at once. */
export const FREE_ACTIVE_PROJECTS = 2;

const ACTIVE: readonly ProjectStatus[] = ["intake", "building", "review"];
/** Does a project with this status count towards the Free limit? Shipped and on hold don't. */
export const isActive = (status: ProjectStatus) => ACTIVE.includes(status);

/** Dodo statuses that keep Pro on. past_due is a failed renewal Dodo is still retrying. */
export const PRO_STATUSES = "('active', 'past_due')";

export type Plan = {
  /** Paid plans are running on this install. */
  on: boolean;
  pro: boolean;
  /** Active projects allowed at once; null for no limit. */
  limit: number | null;
  active: number;
  /** A developer from before paid plans: unlimited projects without Pro. */
  early: boolean;
};

/** When paid plans first ran on this install, recorded the first time anyone asks. */
async function launchedAt(): Promise<number> {
  const read = () => get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'plans_launched_at'");
  const known = await read();
  if (known) return Number(known.value);
  await run("INSERT INTO app_settings (key, value) VALUES ('plans_launched_at', ?) ON CONFLICT DO NOTHING", String(Date.now()));
  return Number((await read())!.value);
}

export async function planOf(userId: number): Promise<Plan> {
  const row = await get<{ active: number; since: number | null; pro: number }>(
    `SELECT u.developer_since AS since,
            (SELECT COUNT(*) FROM projects p WHERE p.developer_id = u.id AND p.status IN ('intake', 'building', 'review')) AS active,
            EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status IN ${PRO_STATUSES}) AS pro
       FROM users u WHERE u.id = ?`,
    userId,
  );
  const active = Number(row?.active ?? 0);
  if (!plansEnabled()) return { on: false, pro: false, limit: null, active, early: false };
  const pro = Boolean(row?.pro);
  const since = row?.since ?? null;
  const early = since === null || Number(since) < (await launchedAt());
  return { on: true, pro, limit: pro || early ? null : FREE_ACTIVE_PROJECTS, active, early };
}

export const hasPro = async (userId: number) => (await planOf(userId)).pro;

export const atLimit = (plan: Plan) => plan.limit !== null && plan.active >= plan.limit;

/** Can this developer start (or reopen) one more project? Call inside the transaction that does it. */
export const canActivate = async (userId: number) => !atLimit(await planOf(userId));
