import { all, get } from "./db";
import { hashToken, looksLikeToken } from "./tokens";

/** A developer's invitation to a client, as an invite link sees it. */
export type OpenInvite = { token_hash: string; developer_id: number; email: string; name: string; developer_name: string; developer_email: string | null };

/** The invite behind a link, if it can still be used. */
export async function openInvite(token: string): Promise<OpenInvite | undefined> {
  if (!looksLikeToken(token)) return undefined;
  return get<OpenInvite>(
    `SELECT i.token_hash, i.developer_id, i.email, i.name,
            COALESCE(d.business_name, d.name) AS developer_name, d.contact_email AS developer_email
       FROM invites i JOIN users d ON d.id = i.developer_id
      WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at > ? AND d.suspended_at IS NULL`,
    hashToken(token), Date.now(),
  );
}

/** A developer's clients (accepted invites), with how many of the developer's projects each has. */
export const clientsOf = (developerId: number) =>
  all<{ id: number; name: string; company: string | null; email: string; since: number; projects: number }>(
    `SELECT u.id, u.name, u.company, u.email, dc.created_at AS since,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = u.id AND p.developer_id = dc.developer_id) AS projects
       FROM developer_clients dc JOIN users u ON u.id = dc.client_id
      WHERE dc.developer_id = ? ORDER BY COALESCE(u.company, u.name) COLLATE NOCASE`,
    developerId,
  );

/** Invites still waiting. Only what the developer typed: nothing about any account the address may have. */
export const waitingInvitesOf = (developerId: number) =>
  all<{ email: string; name: string; created_at: number; expires_at: number }>(
    `SELECT email, name, created_at, expires_at FROM invites
      WHERE developer_id = ? AND accepted_at IS NULL AND cancelled_at IS NULL AND expires_at > ? ORDER BY created_at DESC`,
    developerId, Date.now(),
  );
