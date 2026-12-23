import { cache } from "react";
import { get, run, tx } from "./db";
import { mentionsPlatform } from "./names";

/** A developer's public page, /d/<handle>. `name` is the business name, or else the account's name. */
export type Profile = {
  user_id: number;
  name: string;
  handle: string;
  headline: string;
  about: string | null;
  skills: string[];
  from_cents: number | null;
  links: ProfileLink[];
  taking: boolean;
  public: boolean;
};
export type ProfileLink = { title: string; url: string };

export const MAX_SKILLS = 8;
export const MAX_LINKS = 6;

const HANDLE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Words a visitor would take for the site itself, or that the site may want later. */
const RESERVED = new Set([
  "about", "account", "admin", "administrator", "api", "billing", "contact", "developer", "developers", "help", "invoice", "invoices",
  "login", "me", "new", "official", "payments", "portal", "pricing", "privacy", "pro", "request", "requests", "root", "security",
  "settings", "signup", "staff", "studio", "support", "system", "team", "terms", "verify",
]);

/** Why this can't be a handle, or null when it can. Expects it trimmed and lowercased. */
export function handleError(raw: string): string | null {
  if (raw.length < 3 || raw.length > 30) return "Choose a handle of 3 to 30 characters.";
  if (!HANDLE.test(raw)) return "A handle can use a–z, 0–9 and single hyphens between them.";
  if (RESERVED.has(raw) || mentionsPlatform(raw)) return "That handle is reserved. Choose another.";
  return null;
}

type Row = Omit<Profile, "skills" | "links" | "taking" | "public"> & { skills: string; links: string; taking: number; public: number };
export const PROFILE_COLUMNS = `p.user_id, COALESCE(u.business_name, u.name) AS name, COALESCE(p.handle, '') AS handle, COALESCE(p.headline, '') AS headline,
  p.about, p.skills, p.from_cents, p.links, p.taking, p.public`;

export const toProfile = (r: Row): Profile => ({
  ...r,
  skills: r.skills.split("\n").filter(Boolean),
  links: JSON.parse(r.links) as ProfileLink[],
  taking: Boolean(r.taking),
  public: Boolean(r.public),
});

/** The developer's own profile, public or not; null before they've saved one. */
export async function profileOf(userId: number): Promise<Profile | null> {
  const row = await get<Row>(`SELECT ${PROFILE_COLUMNS} FROM developer_profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ?`, userId);
  return row ? toProfile(row) : null;
}

/** What /d/<handle> shows: a public profile, where an old handle moved to, or null (hidden and missing look alike). */
export const publicProfile = cache(async (handle: string): Promise<{ profile: Profile } | { movedTo: string } | null> => {
  const wanted = handle.toLowerCase();
  if (handleError(wanted)) return null;
  const row = await get<Row>(
    `SELECT ${PROFILE_COLUMNS} FROM profile_handles h JOIN developer_profiles p ON p.user_id = h.user_id JOIN users u ON u.id = p.user_id
      WHERE h.handle = ? AND p.public = 1 AND u.is_developer = 1`,
    wanted,
  );
  if (!row) return null;
  return row.handle === handle ? { profile: toProfile(row) } : { movedTo: row.handle };
});

/** Saves the profile. False when the handle is, or once was, someone else's. */
export async function storeProfile(userId: number, p: Omit<Profile, "user_id" | "name">): Promise<boolean> {
  const now = Date.now();
  return tx(async () => {
    if (p.handle) {
      await run("INSERT INTO profile_handles (handle, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING", p.handle, userId, now);
      const owner = await get<{ user_id: number }>("SELECT user_id FROM profile_handles WHERE handle = ?", p.handle);
      if (owner?.user_id !== userId) return false;
    }
    await run(
      `INSERT INTO developer_profiles (user_id, handle, headline, about, skills, from_cents, links, taking, public, public_since, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET handle = excluded.handle, headline = excluded.headline, about = excluded.about, skills = excluded.skills,
         from_cents = excluded.from_cents, links = excluded.links, taking = excluded.taking, public = excluded.public,
         public_since = COALESCE(public_since, excluded.public_since), updated_at = excluded.updated_at`,
      userId, p.handle || null, p.headline || null, p.about, p.skills.join("\n"), p.from_cents, JSON.stringify(p.links),
      p.taking ? 1 : 0, p.public ? 1 : 0, p.public ? now : null, now,
    );
    return true;
  });
}
