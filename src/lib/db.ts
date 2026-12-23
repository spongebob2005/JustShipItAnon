import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";

/**
 * The database. Two backends, one API:
 * - Turso (hosted SQLite, over HTTPS) when TURSO_DATABASE_URL is set. Use it on serverless hosts
 *   such as Vercel, which have no lasting disk.
 * - Otherwise a local SQLite file through Node's built-in node:sqlite (DATABASE_PATH).
 *
 * Every call is async. Use all/get/run anywhere; inside tx() they join its transaction.
 */

export type SqlValue = null | number | bigint | string | Uint8Array;
type Row = Record<string, unknown>;

const TURSO_URL = process.env.TURSO_DATABASE_URL?.trim() || "";
export const usingTurso = () => Boolean(TURSO_URL);

const DB_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "justshipitanon.db");


const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  company TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'client')),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  summary TEXT,
  client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'intake',
  budget_cents INTEGER NOT NULL DEFAULT 0,
  start_date TEXT,
  due_date TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due_date TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS deliverables (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  notes TEXT,
  url TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'in_review',
  review_note TEXT,
  reviewed_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  -- AUTOINCREMENT: an id is never handed out twice, even after a delete. It is the invoice number
  -- and goes to Dodo as checkout metadata, so a reused id would point a payment at the wrong invoice.
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  due_date TEXT,
  paid_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  project_type TEXT,
  budget TEXT,
  timeline TEXT,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  converted_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_projects_client ON projects(client_id);
CREATE INDEX IF NOT EXISTS idx_milestones_project ON milestones(project_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_project ON deliverables(project_id);
CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id);
CREATE INDEX IF NOT EXISTS idx_invoices_project ON invoices(project_id);
CREATE INDEX IF NOT EXISTS idx_activity_project ON activity(project_id);
-- For the paginated lists and "latest N" queries: newest-first reads without sorting whole tables.
CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at);
CREATE INDEX IF NOT EXISTS idx_invoices_created ON invoices(created_at);
CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at);
CREATE INDEX IF NOT EXISTS idx_messages_project_time ON messages(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_deliverables_project_time ON deliverables(project_id, created_at);

-- Browsers a user has logged in from before. Failed logins from these are counted separately, so
-- someone guessing passwords elsewhere can't lock the real user out of their usual browser.
CREATE TABLE IF NOT EXISTS trusted_devices (
  device_hash TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_used_at INTEGER NOT NULL,
  PRIMARY KEY (device_hash, user_id)
);

-- Every notification email, sent or not. Doubles as the dev outbox when no email provider is set.
CREATE TABLE IF NOT EXISTS emails (
  id INTEGER PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  body_html TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'logged', 'failed')),
  error TEXT,
  created_at INTEGER NOT NULL
);
-- The Outbox pages newest-first and counts by status; without these it reads every stored email body.
CREATE INDEX IF NOT EXISTS idx_emails_created ON emails(created_at);
CREATE INDEX IF NOT EXISTS idx_emails_status ON emails(status);

-- Rate-limit counters (lib/rate-limit.ts). Kept in the database so every server instance shares them.
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);

-- The highest id a table has ever used, kept when rows are deleted (see projects_keep_high_id in setUp),
-- so a new project never gets a deleted one's number. (Projects can't use AUTOINCREMENT: five tables
-- cascade from them, so the copy-and-drop upgrade invoices got would delete their rows.)
CREATE TABLE IF NOT EXISTS id_high_water (
  name TEXT PRIMARY KEY,
  last_id INTEGER NOT NULL
);

-- Which clients work with which developers (a client can have several, and so can a developer).
CREATE TABLE IF NOT EXISTS developer_clients (
  developer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (developer_id, client_id)
);
CREATE INDEX IF NOT EXISTS idx_developer_clients_client ON developer_clients(client_id);

-- A developer's invitation to a client, by email. Only the token's hash is stored; the link is single-use.
CREATE TABLE IF NOT EXISTS invites (
  token_hash TEXT PRIMARY KEY,
  developer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  accepted_at INTEGER,
  cancelled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_invites_developer ON invites(developer_id, created_at);

-- Single-use links sent by email: confirming an address, or setting a new password. Hashes only.
CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

-- A sign-up waiting for its email to be confirmed. The account is only created then, with
-- this sign-up's details, so nobody can claim an address they can't read. Each sign-up has its own link.
CREATE TABLE IF NOT EXISTS pending_signups (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  terms_accepted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_signups_email ON pending_signups(email);

-- A sign-in that passed the password step and now waits for an authenticator-app code.
CREATE TABLE IF NOT EXISTS login_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

-- A contact email a developer typed in Account, waiting for a click from that inbox. Only a confirmed
-- address goes on invoices, invites and Reply-To, so nobody can put someone else's address there.
CREATE TABLE IF NOT EXISTS contact_confirmations (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_confirmations_user ON contact_confirmations(user_id);

-- Pro subscriptions, as Dodo Payments last reported them (lib/subscriptions.ts). synced_at is when that
-- report was asked for, so a slower, older answer never overwrites a newer one.
CREATE TABLE IF NOT EXISTS subscriptions (
  subscription_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL,
  status TEXT NOT NULL,
  period_ends_at INTEGER,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  synced_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id);

-- A developer's reusable project outlines (Pro). Milestones are one per line.
CREATE TABLE IF NOT EXISTS project_templates (
  id INTEGER PRIMARY KEY,
  developer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  summary TEXT,
  milestones TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_project_templates_developer ON project_templates(developer_id);

-- A developer's public page (/d/<handle>). skills: one per line. links: JSON [{title,url}].
CREATE TABLE IF NOT EXISTS developer_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT UNIQUE COLLATE NOCASE,
  headline TEXT,
  about TEXT,
  skills TEXT NOT NULL DEFAULT '',
  from_cents INTEGER,
  links TEXT NOT NULL DEFAULT '[]',
  taking INTEGER NOT NULL DEFAULT 1,
  public INTEGER NOT NULL DEFAULT 0,
  public_since INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_developer_profiles_public ON developer_profiles(public, taking, public_since);

-- Every handle an account has ever used. An old one keeps forwarding to the new one and stays that
-- account's, so nobody can take over a link that was already shared.
CREATE TABLE IF NOT EXISTS profile_handles (
  handle TEXT PRIMARY KEY COLLATE NOCASE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

-- A project brief written on a developer's page, kept for a day until its writer has an account and
-- sends it. Found by a random token in their cookie (hash only here), or by user_id once they have one.
CREATE TABLE IF NOT EXISTS request_drafts (
  token_hash TEXT PRIMARY KEY,
  developer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  details TEXT NOT NULL,
  budget_cents INTEGER NOT NULL DEFAULT 0,
  due_date TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_request_drafts_user ON request_drafts(user_id);
CREATE INDEX IF NOT EXISTS idx_request_drafts_expires ON request_drafts(expires_at);

-- A client's request to one developer: waiting, accepted, declined, withdrawn or expired.
CREATE TABLE IF NOT EXISTS project_requests (
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  developer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  details TEXT NOT NULL,
  budget_cents INTEGER NOT NULL DEFAULT 0,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'waiting',
  note TEXT,
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  answered_at INTEGER,
  expires_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_waiting_request ON project_requests(client_id) WHERE status = 'waiting';
CREATE INDEX IF NOT EXISTS idx_project_requests_developer ON project_requests(developer_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_project_requests_client ON project_requests(client_id, created_at);
CREATE INDEX IF NOT EXISTS idx_project_requests_project ON project_requests(project_id);

-- Something a visitor or a developer reported about an account: its public page, or a request it sent.
-- copy: JSON of what was reported, as it was. told_at: when the site's operator was emailed about it.
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id INTEGER REFERENCES project_requests(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  reporter_email TEXT NOT NULL COLLATE NOCASE,
  reporter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  copy TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  told_at INTEGER,
  closed_at INTEGER,
  outcome TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_report ON reports(user_id, reporter_email, COALESCE(request_id, 0)) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_reports_closed ON reports(closed_at);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON reports(reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_request ON reports(request_id);

-- Emails owed to people whose page or account was hidden, suspended or restored (notices.ts sends them).
CREATE TABLE IF NOT EXISTS account_notices (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  reason TEXT,
  created_at INTEGER NOT NULL,
  sent_at INTEGER,
  cancelled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_account_notices_user ON account_notices(user_id);

-- One-off facts about this install, such as when paid plans first went live.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

/** Columns added after the first release. Each is applied once, to databases that don't have it yet. */
const COLUMN_MIGRATIONS: [table: string, column: string, ddl: string][] = [
  ["invoices", "checkout_session_id", "ALTER TABLE invoices ADD COLUMN checkout_session_id TEXT"],
  ["invoices", "payment_id", "ALTER TABLE invoices ADD COLUMN payment_id TEXT"],
  ["invoices", "paid_via", "ALTER TABLE invoices ADD COLUMN paid_via TEXT"],
  // The open checkout's link and start time, so a second "Pay" click reuses it instead of opening another.
  ["invoices", "checkout_url", "ALTER TABLE invoices ADD COLUMN checkout_url TEXT"],
  ["invoices", "checkout_created_at", "ALTER TABLE invoices ADD COLUMN checkout_created_at INTEGER"],
  // Held while one "Pay" click opens a checkout, so a second click (on any server) waits for it.
  ["invoices", "checkout_lock_until", "ALTER TABLE invoices ADD COLUMN checkout_lock_until INTEGER"],
  // Set for generated passwords: the user has to choose their own before using the app.
  ["users", "must_change_password", "ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0"],
  // The Google account (OpenID "sub") this user signs in with, set at their first Google sign-in.
  ["users", "google_sub", "ALTER TABLE users ADD COLUMN google_sub TEXT"],
  ["users", "google_email", "ALTER TABLE users ADD COLUMN google_email TEXT"],
  // Two-step sign-in (studio account): the authenticator-app secret once confirmed, one being set up,
  // and the last 30-second step a code was used for (so a code works once).
  ["users", "totp_secret", "ALTER TABLE users ADD COLUMN totp_secret TEXT"],
  ["users", "totp_pending", "ALTER TABLE users ADD COLUMN totp_pending TEXT"],
  ["users", "totp_last_step", "ALTER TABLE users ADD COLUMN totp_last_step INTEGER"],
  // The platform (developers and clients). The old role column stays, with every row 'client', so the
  // users table never needs a rebuild (it cascades to most other tables).
  ["users", "is_developer", "ALTER TABLE users ADD COLUMN is_developer INTEGER NOT NULL DEFAULT 0"],
  ["users", "email_verified_at", "ALTER TABLE users ADD COLUMN email_verified_at INTEGER"],
  ["users", "terms_accepted_at", "ALTER TABLE users ADD COLUMN terms_accepted_at INTEGER"],
  // Set when the account has no password it can use and must set one through a reset link.
  ["users", "password_reset_required", "ALTER TABLE users ADD COLUMN password_reset_required INTEGER NOT NULL DEFAULT 0"],
  // What a developer's invoices show as the sender, and how their clients pay them.
  ["users", "business_name", "ALTER TABLE users ADD COLUMN business_name TEXT"],
  ["users", "contact_email", "ALTER TABLE users ADD COLUMN contact_email TEXT"],
  ["users", "invoice_address", "ALTER TABLE users ADD COLUMN invoice_address TEXT"],
  ["users", "tax_id", "ALTER TABLE users ADD COLUMN tax_id TEXT"],
  ["users", "payment_link", "ALTER TABLE users ADD COLUMN payment_link TEXT"],
  ["users", "payment_note", "ALTER TABLE users ADD COLUMN payment_note TEXT"],
  // When the developer side was turned on. NULL for developers from before paid plans existed, who keep
  // unlimited projects for free (lib/plans.ts).
  ["users", "developer_since", "ALTER TABLE users ADD COLUMN developer_since INTEGER"],
  // Pro: the colour on a developer's invoices, and whether unpaid ones get reminder emails.
  ["users", "accent_color", "ALTER TABLE users ADD COLUMN accent_color TEXT"],
  ["users", "invoice_reminders", "ALTER TABLE users ADD COLUMN invoice_reminders INTEGER NOT NULL DEFAULT 0"],
  // Set by whoever runs the site: a page its owner can't bring back, and an account that can't be used.
  ["developer_profiles", "hidden_at", "ALTER TABLE developer_profiles ADD COLUMN hidden_at INTEGER"],
  ["developer_profiles", "hidden_reason", "ALTER TABLE developer_profiles ADD COLUMN hidden_reason TEXT"],
  ["users", "suspended_at", "ALTER TABLE users ADD COLUMN suspended_at INTEGER"],
  ["users", "suspended_reason", "ALTER TABLE users ADD COLUMN suspended_reason TEXT"],
  // Clients can sign up too. Rows from before that are all developers. draft_hash: the brief to send on confirming.
  ["pending_signups", "is_developer", "ALTER TABLE pending_signups ADD COLUMN is_developer INTEGER NOT NULL DEFAULT 1"],
  ["pending_signups", "draft_hash", "ALTER TABLE pending_signups ADD COLUMN draft_hash TEXT"],
  // The last reminder sent for an invoice, as days past its due date (-1: none yet).
  ["invoices", "reminder_stage", "ALTER TABLE invoices ADD COLUMN reminder_stage INTEGER NOT NULL DEFAULT -1"],
  // The developer who runs the project. NULL only before the platform upgrade.
  ["projects", "developer_id", "ALTER TABLE projects ADD COLUMN developer_id INTEGER REFERENCES users(id) ON DELETE CASCADE"],
];

/* ---------------- backends ---------------- */

/** Runs statements on one connection (or inside one transaction). */
interface Conn {
  all(sql: string, params: SqlValue[]): Promise<Row[]>;
  run(sql: string, params: SqlValue[]): Promise<{ changes: number; id: number }>;
}

interface Backend extends Conn {
  /** Runs schema statements, in one round trip where the backend allows. */
  script(stmts: string[]): Promise<void>;
  /** Runs `fn` in a write transaction: committed if it returns, rolled back if it throws. */
  transaction<T>(fn: (conn: Conn) => Promise<T>): Promise<T>;
}

/**
 * Local file. node:sqlite is synchronous and has one connection, so a transaction would otherwise
 * swallow statements from other requests that run while it awaits. Statements outside a
 * transaction wait for it to finish, and transactions queue behind each other.
 */
async function localBackend(): Promise<Backend> {
  const { DatabaseSync } = await import("node:sqlite");
  // Owner-only: the file holds password hashes and session data. (The folder mode applies only
  // when we create it; SQLite gives the -wal/-shm files the same permissions as the database.)
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(DB_PATH, { timeout: 10_000 });
  try {
    fs.chmodSync(DB_PATH, 0o600);
  } catch {
    // Not supported on this filesystem (e.g. Windows); nothing more to do.
  }
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

  const runSync = (sql: string, params: SqlValue[]) => {
    const r = db.prepare(sql).run(...params);
    return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
  };
  // Rows come back with a null prototype; spread them into plain objects so they serialize to Client Components.
  const allSync = (sql: string, params: SqlValue[]): Row[] => db.prepare(sql).all(...params).map((r) => ({ ...r }));
  const direct: Conn = {
    all: async (sql, params) => allSync(sql, params),
    run: async (sql, params) => runSync(sql, params),
  };

  // `busy` is checked and the statement run in one synchronous step, so nothing can slip in between.
  let busy = false;
  let chain: Promise<unknown> = Promise.resolve(); // the last queued transaction
  const outside = async <R>(f: () => R): Promise<R> => {
    while (busy) await chain.catch(() => {});
    return f();
  };

  return {
    all: (sql, params) => outside(() => allSync(sql, params)),
    run: (sql, params) => outside(() => runSync(sql, params)),
    script: (stmts) => outside(() => stmts.forEach((s) => db.exec(s))),
    transaction<T>(fn: (conn: Conn) => Promise<T>): Promise<T> {
      const next = chain.catch(() => {}).then(async () => {
        busy = true;
        // IMMEDIATE takes the write lock up front, so another process can't write in between.
        db.exec("BEGIN IMMEDIATE");
        try {
          const out = await fn(direct);
          db.exec("COMMIT");
          return out;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        } finally {
          busy = false;
        }
      });
      chain = next;
      return next;
    },
  };
}

/** Turso, over HTTPS. Uses the web build of the client: plain fetch, nothing native. */
async function tursoBackend(): Promise<Backend> {
  const { createClient } = await import("@libsql/client/web");
  const client = createClient({ url: TURSO_URL, authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined });

  type Exec = (stmt: { sql: string; args: SqlValue[] }) => Promise<import("@libsql/client/web").ResultSet>;
  const conn = (exec: Exec): Conn => ({
    all: async (sql, args) => {
      const rs = await exec({ sql, args });
      return rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])));
    },
    run: async (sql, args) => {
      const rs = await exec({ sql, args });
      return { changes: rs.rowsAffected, id: Number(rs.lastInsertRowid ?? 0) };
    },
  });

  return {
    ...conn((s) => client.execute(s)),
    script: async (stmts) => void (await client.batch(stmts, "write")),
    async transaction<T>(fn: (conn: Conn) => Promise<T>): Promise<T> {
      const t = await client.transaction("write");
      try {
        const out = await fn(conn((s) => t.execute(s)));
        await t.commit();
        return out;
      } finally {
        t.close(); // rolls back if not committed
      }
    },
  };
}

/* ---------------- first start ---------------- */

async function setUp(db: Backend) {
  // Comment lines stripped first, so a ";" inside a comment can't split a statement.
  const stmts = SCHEMA.replace(/^\s*--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);
  await db.script(stmts);
  // One transaction, so two servers starting together can't both migrate or both seed.
  await db.transaction(async (c) => {
    for (const [table, column, ddl] of COLUMN_MIGRATIONS) {
      const cols = await c.all(`PRAGMA table_info(${table})`, []);
      if (!cols.some((col) => col.name === column)) await c.run(ddl, []);
    }
    await rebuildInvoicesWithAutoincrement(c);
    // Created here, not in SCHEMA: its body has semicolons, which the SCHEMA split would cut.
    await c.run(
      `CREATE TRIGGER IF NOT EXISTS projects_keep_high_id AFTER DELETE ON projects BEGIN
         INSERT OR REPLACE INTO id_high_water (name, last_id)
           VALUES ('projects', MAX(OLD.id, COALESCE((SELECT last_id FROM id_high_water WHERE name = 'projects'), 0)));
       END`,
      [],
    );
    // Needs the column above. One Google account can belong to one user only (NULLs don't clash).
    await c.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub)", []);
    await c.run("CREATE INDEX IF NOT EXISTS idx_projects_developer ON projects(developer_id, updated_at)", []);
    await upgradeToPlatform(c);
  });
}

/**
 * Databases made before invoice ids used AUTOINCREMENT could hand a deleted invoice's id (and so its
 * number and any Dodo payment pointing at it) to the next invoice. SQLite can't add AUTOINCREMENT to a
 * table, so copy it once into one that has it. The stored CREATE statement already lists every column,
 * including ones added later, so the copy keeps them all in order. Nothing references invoices, so
 * dropping the old table can't cascade anywhere. Runs inside setUp's transaction.
 */
async function rebuildInvoicesWithAutoincrement(c: Conn) {
  const [table] = (await c.all("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'invoices'", [])) as { sql: string }[];
  if (!table || /\bAUTOINCREMENT\b/i.test(table.sql)) return;
  const ddl = table.sql
    .replace(/^CREATE TABLE\s+(IF NOT EXISTS\s+)?["`]?invoices["`]?/i, "CREATE TABLE invoices_rebuild")
    .replace(/\bid\s+INTEGER\s+PRIMARY\s+KEY\b/i, "id INTEGER PRIMARY KEY AUTOINCREMENT");
  if (!ddl.startsWith("CREATE TABLE invoices_rebuild") || !/\bAUTOINCREMENT\b/.test(ddl)) {
    throw new Error(`Can't upgrade the invoices table automatically; its schema is unexpected: ${table.sql}`);
  }
  await c.run("DROP TABLE IF EXISTS invoices_rebuild", []);
  await c.run(ddl, []);
  await c.run("INSERT INTO invoices_rebuild SELECT * FROM invoices", []);
  await c.run("DROP TABLE invoices", []);
  await c.run("ALTER TABLE invoices_rebuild RENAME TO invoices", []);
  await c.run("CREATE INDEX IF NOT EXISTS idx_invoices_project ON invoices(project_id)", []);
  await c.run("CREATE INDEX IF NOT EXISTS idx_invoices_created ON invoices(created_at)", []);
}

/**
 * One-time move from the single-studio version to the platform, run while an admin account still
 * exists (so never again afterwards, and never on a fresh database). The studio admin becomes an
 * ordinary developer who runs every existing project and works with every existing client. Clients
 * still on a password the studio generated (and so knows) lose it and are signed out: they set their
 * own through a reset link. Accounts that existed before count as verified. Runs inside setUp's
 * transaction, so two servers starting together can't both do it.
 */
async function upgradeToPlatform(c: Conn) {
  const admins = (await c.all("SELECT id FROM users WHERE role = 'admin' ORDER BY id", [])) as { id: number }[];
  if (admins.length === 0) return;
  const owner = Number(admins[0].id);
  const now = Date.now();
  await c.run("UPDATE users SET email_verified_at = ? WHERE email_verified_at IS NULL", [now]);
  await c.run("UPDATE projects SET developer_id = ? WHERE developer_id IS NULL", [owner]);
  await c.run(
    "INSERT OR IGNORE INTO developer_clients (developer_id, client_id, created_at) SELECT ?, id, ? FROM users WHERE role = 'client'",
    [owner, now],
  );
  await c.run(
    "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role = 'client' AND must_change_password = 1)",
    [],
  );
  await c.run(
    "UPDATE users SET password_hash = 'none', must_change_password = 0, password_reset_required = 1 WHERE role = 'client' AND must_change_password = 1",
    [],
  );
  await c.run("UPDATE users SET is_developer = 1, role = 'client' WHERE role = 'admin'", []);
}

// Opened lazily (first query), and kept on globalThis so dev hot-reloads reuse one connection.
// A failed start isn't cached: the next query tries again.
const g = globalThis as unknown as { __jsiaDb?: Promise<Backend> };
function backend(): Promise<Backend> {
  return (g.__jsiaDb ??= (async () => {
    const db = await (usingTurso() ? tursoBackend() : localBackend());
    await setUp(db);
    return db;
  })().catch((e) => {
    g.__jsiaDb = undefined;
    throw e;
  }));
}

/* ---------------- queries ---------------- */

const inTx = new AsyncLocalStorage<Conn>();
const conn = async (): Promise<Conn> => inTx.getStore() ?? (await backend());

export async function all<T = Row>(sql: string, ...params: SqlValue[]): Promise<T[]> {
  return (await (await conn()).all(sql, params)) as T[];
}

export async function get<T = Row>(sql: string, ...params: SqlValue[]): Promise<T | undefined> {
  return (await all<T>(sql, ...params))[0];
}

export async function run(sql: string, ...params: SqlValue[]) {
  return (await conn()).run(sql, params);
}

/** Runs `fn` in one transaction. all/get/run called inside it (at any depth) join it. Nested calls share the outer one. */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (inTx.getStore()) return fn();
  return (await backend()).transaction((c) => inTx.run(c, fn));
}
