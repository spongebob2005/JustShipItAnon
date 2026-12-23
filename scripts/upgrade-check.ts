/**
 * Upgrade check: starts the app's database code on a copy of a pre-platform database (one studio
 * admin, two clients, projects, invoices, messages) and checks the one-time upgrade to developer
 * accounts keeps every row and runs only once. Then the same for a database from before developer
 * pages and project requests.
 *
 *   npm run upgrade:check
 *
 * Uses a throwaway file in the OS temp folder; never touches data/ or Turso. Exits non-zero on any failure.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "jsia-upgrade-"));
const DB_PATH = path.join(TMP, "old.db");

let failures = 0;
const check = (ok: boolean, msg: string, detail = "") => {
  if (ok) console.log(`  \x1b[32m✓\x1b[0m ${msg}`);
  else {
    failures++;
    console.log(`  \x1b[31m✗ ${msg}${detail ? ` (${detail})` : ""}\x1b[0m`);
  }
};

/* ---------- a database as the studio version (before the platform) left it ---------- */
{
  const old = new DatabaseSync(DB_PATH);
  old.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, company TEXT,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('admin', 'client')), created_at INTEGER NOT NULL,
      must_change_password INTEGER NOT NULL DEFAULT 0, google_sub TEXT, google_email TEXT,
      totp_secret TEXT, totp_pending TEXT, totp_last_step INTEGER
    );
    CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
    CREATE TABLE projects (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, summary TEXT,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'intake',
      budget_cents INTEGER NOT NULL DEFAULT 0, start_date TEXT, due_date TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL, amount_cents INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'draft', due_date TEXT,
      paid_at INTEGER, created_at INTEGER NOT NULL
    );
  `);
  const now = Date.now();
  const ins = (sql: string, ...p: (string | number | null)[]) => old.prepare(sql).run(...p);
  ins("INSERT INTO users (id, email, name, password_hash, role, created_at, totp_secret) VALUES (1, 'owner@old.test', 'Owner', 'scrypt$x', 'admin', ?, 'SECRET')", now);
  ins("INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (2, 'settled@old.test', 'Settled', 'scrypt$y', 'client', ?)", now);
  ins("INSERT INTO users (id, email, name, password_hash, role, created_at, must_change_password) VALUES (3, 'temp@old.test', 'Temp', 'scrypt$z', 'client', ?, 1)", now);
  ins("INSERT INTO sessions VALUES ('s-owner', 1, ?), ('s-settled', 2, ?), ('s-temp', 3, ?)", now + 1e9, now + 1e9, now + 1e9);
  ins("INSERT INTO projects (id, name, client_id, created_at, updated_at) VALUES (1, 'Site', 2, ?, ?), (2, 'App', 3, ?, ?)", now, now, now, now);
  ins("INSERT INTO messages (project_id, user_id, body, created_at) VALUES (1, 2, 'hi', ?), (2, 1, 'hello', ?)", now, now);
  ins("INSERT INTO invoices (project_id, title, amount_cents, status, created_at) VALUES (1, 'Deposit', 50000, 'sent', ?), (2, 'Final', 90000, 'paid', ?)", now, now);
  old.close();
}

/* ---------- start the new code on it, twice ---------- */
process.env.DATABASE_PATH = DB_PATH;
process.env.TURSO_DATABASE_URL = "";
const g = globalThis as unknown as { __jsiaDb?: Promise<unknown> };

async function start() {
  g.__jsiaDb = undefined; // as a fresh server process would
  const db = await import("../src/lib/db");
  await db.all("SELECT 1");
}

async function main() {
  await start();
  await start();

  const q = new DatabaseSync(DB_PATH, { readOnly: true, timeout: 5000 });
  const one = <T = Record<string, unknown>>(sql: string, ...p: (string | number)[]) => q.prepare(sql).get(...p) as T;
  const n = (sql: string, ...p: (string | number)[]) => Number(one<{ n: number }>(sql, ...p).n);

  console.log("\n\x1b[1mUpgrade to the platform\x1b[0m");
  check(n("SELECT COUNT(*) n FROM users") === 3 && n("SELECT COUNT(*) n FROM projects") === 2, "no users or projects lost");
  check(n("SELECT COUNT(*) n FROM messages") === 2 && n("SELECT COUNT(*) n FROM invoices") === 2, "no messages or invoices lost");
  const owner = one<{ is_developer: number; role: string; totp_secret: string; password_hash: string }>("SELECT * FROM users WHERE id = 1");
  check(owner.is_developer === 1 && owner.role === "client", "the studio admin is now a developer, and no row has the admin role", JSON.stringify(owner));
  check(owner.totp_secret === "SECRET" && owner.password_hash === "scrypt$x", "the owner keeps their password and two-step secret");
  check(n("SELECT COUNT(*) n FROM users WHERE role = 'admin'") === 0, "no admin accounts remain");
  check(n("SELECT COUNT(*) n FROM projects WHERE developer_id = 1") === 2, "every project belongs to the owner");
  check(n("SELECT COUNT(*) n FROM developer_clients WHERE developer_id = 1 AND client_id IN (2, 3)") === 2, "both clients are linked to the owner");
  check(n("SELECT COUNT(*) n FROM users WHERE email_verified_at IS NULL") === 0, "existing accounts count as verified");
  const temp = one<{ password_hash: string; must_change_password: number; password_reset_required: number }>("SELECT * FROM users WHERE id = 3");
  check(temp.password_hash === "none" && temp.password_reset_required === 1 && temp.must_change_password === 0, "a studio-issued temporary password is cleared and a reset is required", JSON.stringify(temp));
  check(n("SELECT COUNT(*) n FROM sessions WHERE user_id = 3") === 0, "that client is signed out everywhere");
  check(n("SELECT COUNT(*) n FROM sessions WHERE user_id IN (1, 2)") === 2, "everyone else stays signed in");
  const settled = one<{ password_hash: string; password_reset_required: number }>("SELECT * FROM users WHERE id = 2");
  check(settled.password_hash === "scrypt$y" && settled.password_reset_required === 0, "a client with their own password is untouched");
  q.close();

  // A new account made after the upgrade must not be treated as old-shape by a later start.
  const w = new DatabaseSync(DB_PATH, { timeout: 5000 });
  w.prepare("INSERT INTO users (email, name, password_hash, role, created_at, must_change_password) VALUES ('new@old.test', 'New', 'scrypt$n', 'client', ?, 1)").run(Date.now());
  w.close();
  await start();
  const r = new DatabaseSync(DB_PATH, { readOnly: true });
  const fresh = r.prepare("SELECT password_hash, email_verified_at FROM users WHERE email = 'new@old.test'").get() as { password_hash: string; email_verified_at: number | null };
  check(fresh.password_hash === "scrypt$n" && fresh.email_verified_at === null, "a later start leaves accounts made after the upgrade alone", JSON.stringify(fresh));
  r.close();

  await fromStageOne();
  await fromBeforeReports();
}

/** A database from just before reports, with a developer whose page is public. */
async function fromBeforeReports() {
  console.log("\n\x1b[1mUpgrade to reports\x1b[0m");
  const old = new DatabaseSync(DB_PATH, { timeout: 5000 });
  old.exec("DROP TABLE reports; DROP TABLE account_notices;");
  for (const c of ["hidden_at", "hidden_reason"]) old.exec(`ALTER TABLE developer_profiles DROP COLUMN ${c}`);
  for (const c of ["suspended_at", "suspended_reason"]) old.exec(`ALTER TABLE users DROP COLUMN ${c}`);
  old.prepare("INSERT INTO profile_handles VALUES ('owner', 1, ?)").run(Date.now());
  old.prepare("INSERT INTO developer_profiles (user_id, handle, headline, public, public_since, updated_at) VALUES (1, 'owner', 'Still here', 1, ?, ?)").run(Date.now(), Date.now());
  const users = Number((old.prepare("SELECT COUNT(*) n FROM users").get() as { n: number }).n);
  old.close();
  await start();
  await start();
  const { publicProfile } = await import("../src/lib/profiles");
  const found = await publicProfile("owner");
  check(Boolean(found && "profile" in found && found.profile.headline === "Still here"), "a public page stays public", JSON.stringify(found));
  const now = new DatabaseSync(DB_PATH, { readOnly: true, timeout: 5000 });
  check(Number((now.prepare("SELECT COUNT(*) n FROM users WHERE suspended_at IS NULL").get() as { n: number }).n) === users, "every account is kept, and none is suspended");
  now.close();
}

/** A database from just before developer pages and requests, with a sign-up still waiting for its email link. */
async function fromStageOne() {
  console.log("\n\x1b[1mUpgrade to developer pages and requests\x1b[0m");
  const { peekPendingSignup } = await import("../src/lib/pending-signup");
  const token = crypto.randomBytes(32).toString("base64url");
  const before = new DatabaseSync(DB_PATH, { timeout: 5000 });
  before.exec("DROP TABLE project_requests; DROP TABLE request_drafts; DROP TABLE profile_handles; DROP TABLE developer_profiles;");
  before.exec("ALTER TABLE pending_signups DROP COLUMN is_developer; ALTER TABLE pending_signups DROP COLUMN draft_hash;");
  before.prepare("INSERT INTO pending_signups (token_hash, email, name, password_hash, terms_accepted_at, expires_at) VALUES (?, 'mid@old.test', 'Mid', 'scrypt$m', ?, ?)")
    .run(crypto.createHash("sha256").update(token).digest("hex"), Date.now(), Date.now() + 1e8);
  const tables = (before.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((t) => t.name);
  const counts = (d: DatabaseSync) => JSON.stringify(tables.map((t) => [t, Number((d.prepare(`SELECT COUNT(*) n FROM "${t}"`).get() as { n: number }).n)]));
  const had = counts(before);
  before.close();
  await start();
  await start();
  const after = new DatabaseSync(DB_PATH, { readOnly: true, timeout: 5000 });
  check(counts(after) === had, "every table keeps every row", counts(after));
  check(["developer_profiles", "profile_handles", "request_drafts", "project_requests"].every((t) => after.prepare("SELECT 1 FROM sqlite_master WHERE name = ?").get(t)), "the new tables are there");
  check((after.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check === "ok", "the database is intact");
  after.close();
  const waiting = await peekPendingSignup(token);
  check(waiting?.is_developer === 1 && waiting.draft_hash === null && waiting.password_hash === "scrypt$m", "a sign-up already waiting for its link still makes a developer", JSON.stringify(waiting));
}

main()
  .catch((e) => {
    failures++;
    console.error("\n\x1b[31mThe upgrade check crashed:\x1b[0m", e);
  })
  .finally(() => {
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(failures ? `\n\x1b[31m${failures} check(s) failed.\x1b[0m` : "\n\x1b[32mUpgrade checks passed.\x1b[0m");
    process.exit(failures ? 1 : 0);
  });
