import { cookies } from "next/headers";
import { homeFor } from "./auth";
import { get, run, tx } from "./db";
import { notifyRequestReceived } from "./notify";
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
  const result = await tx(async (): Promise<{ id: number } | { error: string }> => {
    const open = await get(
      "SELECT 1 AS ok FROM developer_profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND p.public = 1 AND p.taking = 1 AND u.is_developer = 1",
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
