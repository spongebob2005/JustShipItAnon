import { cookies } from "next/headers";
import { homeFor } from "./auth";
import { all, get, run, tx } from "./db";
import { notifyRequestAnswered, notifyRequestReceived } from "./notify";
import { VISIBLE } from "./profiles";
import { insertProject } from "./project-create";
import { consume, type Limit, refund } from "./rate-limit";
import { hashToken, looksLikeToken, newToken } from "./tokens";
import type { User } from "./types";

/*
 * Project requests: a client asks one developer to take on a project. The brief is a draft first (it's
 * written before the client has an account), then a request, and a project once the developer accepts.
 */

const DAY = 86_400_000;
export const DRAFT_COOKIE = "jsia_draft";
/** The same life as a sign-up confirmation link, so a brief is still there when its writer confirms. */
export const DRAFT_TTL_MS = DAY;
/** How long a developer has to answer. */
export const REQUEST_TTL_MS = 14 * DAY;

const PER_CLIENT: Limit = { limit: 5, windowMs: DAY };
const PER_PAIR: Limit = { limit: 3, windowMs: 30 * DAY };
/** Past this, requests still arrive but aren't emailed, so nobody can flood an inbox or use up the site's email allowance. */
const EMAILS_PER_DEVELOPER: Limit = { limit: 20, windowMs: DAY };

export type Brief = { name: string; details: string; budget_cents: number; due_date: string | null };
export type Draft = Brief & { token_hash: string; developer_id: number; developer_name: string };

/** Keeps a brief for a day and remembers it in this browser. Replaces the last one it kept. */
export async function saveDraft(developerId: number, userId: number | null, b: Brief) {
  const jar = await cookies();
  const token = newToken();
  const now = Date.now();
  await run("DELETE FROM request_drafts WHERE expires_at <= ? OR token_hash = ? OR user_id = ?", now, hashToken(jar.get(DRAFT_COOKIE)?.value ?? ""), userId);
  await run(
    "INSERT INTO request_drafts (token_hash, developer_id, user_id, name, details, budget_cents, due_date, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    hashToken(token), developerId, userId, b.name, b.details, b.budget_cents, b.due_date, now + DRAFT_TTL_MS,
  );
  jar.set(DRAFT_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DRAFT_TTL_MS / 1000,
  });
}

const DRAFT = `SELECT d.token_hash, d.developer_id, d.name, d.details, d.budget_cents, d.due_date, COALESCE(u.business_name, u.name) AS developer_name
  FROM request_drafts d JOIN users u ON u.id = d.developer_id WHERE d.expires_at > ?`;

/** The brief waiting in this browser, or else the one kept for this account. Never one kept for another account. */
export async function currentDraft(userId?: number): Promise<Draft | null> {
  const token = (await cookies()).get(DRAFT_COOKIE)?.value ?? "";
  const now = Date.now();
  const me = userId ?? 0;
  const mine = looksLikeToken(token) ? await get<Draft>(`${DRAFT} AND d.token_hash = ? AND (d.user_id IS NULL OR d.user_id = ?)`, now, hashToken(token), me) : undefined;
  return mine ?? (userId ? await get<Draft>(`${DRAFT} AND d.user_id = ? ORDER BY d.expires_at DESC LIMIT 1`, now, userId) : undefined) ?? null;
}

/** Throws away the unsent brief in this browser, and any kept for this account. Never one kept for another account. */
export async function discardDrafts(userId?: number) {
  const jar = await cookies();
  const me = userId ?? 0;
  await run("DELETE FROM request_drafts WHERE user_id = ? OR (token_hash = ? AND user_id IS NULL)", me, hashToken(jar.get(DRAFT_COOKIE)?.value ?? ""));
  jar.delete(DRAFT_COOKIE);
}

export const draftByHash = async (hash: string): Promise<Draft | null> => (await get<Draft>(`${DRAFT} AND d.token_hash = ?`, Date.now(), hash)) ?? null;

/** Keeps a draft for as long as the sign-up link that will send it. */
export const keepDraft = (hash: string) => run("UPDATE request_drafts SET expires_at = ? WHERE token_hash = ?", Date.now() + DRAFT_TTL_MS, hash);

/** Where someone lands after signing in: back at a brief they haven't sent yet, or their usual home. */
export const landingFor = async (user: Pick<User, "id" | "is_developer">) => ((await currentDraft(user.id)) ? "/request" : homeFor(user));

/**
 * Turns a draft into a request, for an account whose email is confirmed. Every way of signing up or in
 * ends here. Nothing changes when it's refused, so the writer keeps their text.
 */
export async function sendRequest(client: Pick<User, "id">, draft: Draft): Promise<{ id: number } | { error: string }> {
  if (client.id === draft.developer_id) return { error: "This is your own page: you can't send a request to yourself." };
  await expireRequests(Date.now(), client.id); // an overdue one must not block this one until the daily run
  const result = await tx(async (): Promise<{ id: number } | { error: string }> => {
    const open = await get(
      `SELECT 1 AS ok FROM developer_profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND p.taking = 1 AND ${VISIBLE}`,
      draft.developer_id,
    );
    if (!open) return { error: `${draft.developer_name} isn't taking requests right now. Nothing was sent, and your text is kept for a day.` };
    if (await get("SELECT 1 AS ok FROM project_requests WHERE client_id = ? AND status = 'waiting'", client.id)) return { error: ALREADY_WAITING };

    const day = `request:client:${client.id}`;
    if (await consume([[day, PER_CLIENT]])) return { error: "You've sent 5 requests in the last day. Try again tomorrow." };
    if (await consume([[`request:pair:${client.id}:${draft.developer_id}`, PER_PAIR]])) {
      await refund(day);
      return { error: `You've asked ${draft.developer_name} 3 times in the last 30 days. Try another developer.` };
    }
    // Only the request that removes the draft sends it, so a double click can't send it twice.
    const { changes } = await run("DELETE FROM request_drafts WHERE token_hash = ?", draft.token_hash);
    if (!changes) return { error: "This request was already sent." };
    const now = Date.now();
    const { id } = await run(
      "INSERT INTO project_requests (client_id, developer_id, name, details, budget_cents, due_date, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      client.id, draft.developer_id, draft.name, draft.details, draft.budget_cents, draft.due_date, now, now + REQUEST_TTL_MS,
    );
    return { id };
  });
  if ("id" in result && !(await consume([[`request:emails:${draft.developer_id}`, EMAILS_PER_DEVELOPER]]))) await notifyRequestReceived(result.id);
  return result;
}

const ALREADY_WAITING = "You already have a request waiting for an answer. Withdraw it on your portal page to send this one.";

/* ---------------- answering ---------------- */

export type RequestStatus = "waiting" | "accepted" | "declined" | "withdrawn" | "expired";
export type RequestRow = Brief & {
  id: number;
  client_id: number;
  developer_id: number;
  status: RequestStatus;
  note: string | null;
  project_id: number | null;
  created_at: number;
  expires_at: number;
  client_name: string;
  client_email: string;
  developer_name: string;
};

/** Reads requests with both names. One past its date counts as expired even before the daily run marks it. */
const REQUESTS = `SELECT * FROM (
  SELECT r.id, r.client_id, r.developer_id, r.name, r.details, r.budget_cents, r.due_date, r.note, r.project_id, r.created_at, r.expires_at,
         CASE WHEN r.status = 'waiting' AND r.expires_at <= ? THEN 'expired' ELSE r.status END AS status,
         u.name AS client_name, u.email AS client_email, COALESCE(dv.business_name, dv.name) AS developer_name
    FROM project_requests r JOIN users u ON u.id = r.client_id JOIN users dv ON dv.id = r.developer_id)`;

/** A developer's requests: the waiting ones (oldest first), and the latest others. */
export async function requestsFor(developerId: number): Promise<{ waiting: RequestRow[]; answered: RequestRow[] }> {
  const now = Date.now();
  const [waiting, answered] = await Promise.all([
    all<RequestRow>(`${REQUESTS} WHERE developer_id = ? AND status = 'waiting' ORDER BY created_at LIMIT 100`, now, developerId),
    all<RequestRow>(`${REQUESTS} WHERE developer_id = ? AND status <> 'waiting' ORDER BY created_at DESC LIMIT 50`, now, developerId),
  ]);
  return { waiting, answered };
}

/** A client's own requests, newest first. */
export const requestsBy = (clientId: number) => all<RequestRow>(`${REQUESTS} WHERE client_id = ? ORDER BY created_at DESC, id DESC LIMIT 10`, Date.now(), clientId);

/** The latest brief this client could send again: one that was declined, withdrawn or never answered. */
export const lastBrief = async (clientId: number): Promise<Brief | null> =>
  (await get<RequestRow>(`${REQUESTS} WHERE client_id = ? AND status IN ('declined', 'withdrawn', 'expired') ORDER BY created_at DESC, id DESC LIMIT 1`, Date.now(), clientId)) ?? null;

const GONE = "This request was already answered, was withdrawn or has expired.";
const NO_ROOM = "Your Free plan already has 2 active projects. Ship one, put it on hold or upgrade to Pro, then accept this. It stays here until it expires.";

/** Accepts a request: its client becomes this developer's client and its brief a project. All of it or nothing. */
export async function accept(requestId: number, developerId: number): Promise<{ projectId: number } | { error: string }> {
  class NoRoom extends Error {}
  try {
    const projectId = await tx(async () => {
      const now = Date.now();
      // Only one click gets to change it from waiting, so a request makes at most one project.
      const { changes } = await run(
        "UPDATE project_requests SET status = 'accepted', answered_at = ? WHERE id = ? AND developer_id = ? AND status = 'waiting' AND expires_at > ?",
        now, requestId, developerId, now,
      );
      if (!changes) return null;
      const r = (await get<Brief & { client_id: number }>("SELECT client_id, name, details, budget_cents, due_date FROM project_requests WHERE id = ?", requestId))!;
      await run("INSERT INTO developer_clients (developer_id, client_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", developerId, r.client_id, now);
      const id = await insertProject({
        developerId, clientId: r.client_id, name: r.name, summary: r.details, status: "intake",
        budgetCents: r.budget_cents, startDate: null, dueDate: r.due_date, milestones: [],
      });
      if (id === null) throw new NoRoom(); // rolls everything back: still waiting, no client link
      await run("UPDATE project_requests SET project_id = ? WHERE id = ?", id, requestId);
      return id;
    });
    if (projectId === null) return { error: GONE };
    await notifyRequestAnswered(requestId);
    return { projectId };
  } catch (e) {
    if (e instanceof NoRoom) return { error: NO_ROOM };
    throw e;
  }
}

export async function decline(requestId: number, developerId: number, note: string): Promise<{ ok: true } | { error: string }> {
  const now = Date.now();
  const { changes } = await run(
    "UPDATE project_requests SET status = 'declined', note = ?, answered_at = ? WHERE id = ? AND developer_id = ? AND status = 'waiting' AND expires_at > ?",
    note || null, now, requestId, developerId, now,
  );
  if (!changes) return { error: GONE };
  await notifyRequestAnswered(requestId);
  return { ok: true };
}

/** The client takes a waiting request back. Nobody is emailed. */
export const withdraw = (requestId: number, clientId: number) =>
  run("UPDATE project_requests SET status = 'withdrawn', answered_at = ? WHERE id = ? AND client_id = ? AND status = 'waiting'", Date.now(), requestId, clientId);

/** Most closed in one go, so their emails can't use up the email service's daily allowance. The rest go the next day. */
const MAX_EXPIRED_PER_RUN = 100;

/** Closes requests nobody answered in time (all, or one client's) and tells each client once. Returns how many. */
export async function expireRequests(now = Date.now(), clientId?: number): Promise<number> {
  // Each row is returned only to the run that changed it, so two at once never email the same client twice.
  const rows = await all<{ id: number }>(
    `UPDATE project_requests SET status = 'expired', answered_at = ?
      WHERE status = 'waiting' AND id IN (SELECT id FROM project_requests WHERE status = 'waiting' AND expires_at <= ? AND client_id = COALESCE(?, client_id) ORDER BY expires_at LIMIT ?)
      RETURNING id`,
    now, now, clientId ?? null, MAX_EXPIRED_PER_RUN,
  );
  // The daily run also clears out briefs that were never sent.
  if (clientId === undefined) await run("DELETE FROM request_drafts WHERE expires_at <= ?", now);
  for (const r of rows) await notifyRequestAnswered(r.id, clientId === undefined);
  return rows.length;
}
