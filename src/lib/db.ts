import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { hashPasswordSync } from "./password";

const DB_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "justshipitanon.db");

/**
 * Where first-run generated passwords go in production: an owner-only file next to the database,
 * not the server log (logs are often kept for months or shipped to other services).
 * Deleted as soon as the studio admin sets their own password (actions/auth.ts).
 */
export const INITIAL_PASSWORDS_FILE = path.join(path.dirname(DB_PATH), "initial-passwords.txt");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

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
  id INTEGER PRIMARY KEY,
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
`;

/** Columns added after the first release. Each is applied once, to databases that don't have it yet. */
const COLUMN_MIGRATIONS: [table: string, column: string, ddl: string][] = [
  ["invoices", "checkout_session_id", "ALTER TABLE invoices ADD COLUMN checkout_session_id TEXT"],
  ["invoices", "payment_id", "ALTER TABLE invoices ADD COLUMN payment_id TEXT"],
  ["invoices", "paid_via", "ALTER TABLE invoices ADD COLUMN paid_via TEXT"],
  // The open checkout's link and start time, so a second "Pay" click reuses it instead of opening another.
  ["invoices", "checkout_url", "ALTER TABLE invoices ADD COLUMN checkout_url TEXT"],
  ["invoices", "checkout_created_at", "ALTER TABLE invoices ADD COLUMN checkout_created_at INTEGER"],
  // Set for generated passwords: the user has to choose their own before using the app.
  ["users", "must_change_password", "ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0"],
  // The Google account (OpenID "sub") this user signs in with, set at their first Google sign-in.
  ["users", "google_sub", "ALTER TABLE users ADD COLUMN google_sub TEXT"],
  ["users", "google_email", "ALTER TABLE users ADD COLUMN google_email TEXT"],
];

function migrate(db: DatabaseSync) {
  for (const [table, column, ddl] of COLUMN_MIGRATIONS) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) db.exec(ddl);
  }
  // Needs the column above. One Google account can belong to one user only (NULLs don't clash).
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub)");
}

function open(): DatabaseSync {
  // Owner-only: the file holds password hashes and session data. (The folder mode applies only
  // when we create it; SQLite gives the -wal/-shm files the same permissions as the database.)
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(DB_PATH, { timeout: 10_000 });
  try {
    fs.chmodSync(DB_PATH, 0o600);
  } catch {
    // Not supported on this filesystem (e.g. Windows); nothing more to do.
  }
  db.exec(SCHEMA);
  // IMMEDIATE takes the write lock up front, so two processes starting together can't both seed or migrate.
  db.exec("BEGIN IMMEDIATE");
  try {
    migrate(db);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
    if (n === 0) seed(db);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return db;
}

/**
 * First run: create the studio admin, and nothing else (no demo accounts or sample data).
 * The password comes from ADMIN_PASSWORD, or is generated and written to INITIAL_PASSWORDS_FILE
 * (owner-only, never the log); a generated one must be changed at first login.
 */
function seed(db: DatabaseSync) {
  const adminEmail = process.env.ADMIN_EMAIL?.trim() || "admin@justshipitanon.dev";
  let password = process.env.ADMIN_PASSWORD;
  let mustChange = 0;
  if (!password) {
    password = randomBytes(12).toString("base64url");
    mustChange = 1;
    fs.writeFileSync(INITIAL_PASSWORDS_FILE, `${adminEmail}  ${password}\n`, { flag: "a", mode: 0o600 });
    console.log(
      `[setup] Created the studio login ${adminEmail}. Its first-login password is in ${INITIAL_PASSWORDS_FILE} ` +
        "(readable by this user only). You'll choose your own when you log in, and the file is deleted then. " +
        "Set ADMIN_EMAIL and ADMIN_PASSWORD before the first start to skip this.",
    );
  }
  db.prepare(
    "INSERT INTO users (email, name, company, password_hash, role, created_at, must_change_password) VALUES (?, ?, ?, ?, 'admin', ?, ?)",
  ).run(adminEmail, "Studio Admin", null, hashPasswordSync(password), Date.now(), mustChange);
}

// Opened lazily (first query), and kept on globalThis so dev hot-reloads reuse one connection.
const g = globalThis as unknown as { __jsiaDb?: DatabaseSync };
export function getDb(): DatabaseSync {
  return (g.__jsiaDb ??= open());
}

type Row = Record<string, unknown>;

/** Rows come back with a null prototype; spread them into plain objects so they serialize to Client Components. */
export function all<T = Row>(sql: string, ...params: SQLInputValue[]): T[] {
  return getDb().prepare(sql).all(...params).map((r) => ({ ...r }) as T);
}

export function get<T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined {
  const r = getDb().prepare(sql).get(...params);
  return r ? ({ ...r } as T) : undefined;
}

export function run(sql: string, ...params: SQLInputValue[]) {
  const r = getDb().prepare(sql).run(...params);
  return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
}

export function tx<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
