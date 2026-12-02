import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { hashSync } from "bcryptjs";

const DB_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "justshipitanon.db");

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
`;

/** Columns added after the first release. Each is applied once, to databases that don't have it yet. */
const COLUMN_MIGRATIONS: [table: string, column: string, ddl: string][] = [
  ["invoices", "checkout_session_id", "ALTER TABLE invoices ADD COLUMN checkout_session_id TEXT"],
  ["invoices", "payment_id", "ALTER TABLE invoices ADD COLUMN payment_id TEXT"],
  ["invoices", "paid_via", "ALTER TABLE invoices ADD COLUMN paid_via TEXT"],
];

function migrate(db: DatabaseSync) {
  for (const [table, column, ddl] of COLUMN_MIGRATIONS) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) db.exec(ddl);
  }
}

function open(): DatabaseSync {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH, { timeout: 10_000 });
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

const DAY = 86_400_000;
const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);

function seed(db: DatabaseSync) {
  const now = Date.now();
  const production = process.env.NODE_ENV === "production";
  // Demo projects and the demo client: always in development, in production only when asked for.
  const demo = process.env.SEED_DEMO ? process.env.SEED_DEMO === "1" : !production;
  // The well-known demo passwords are only ever used in development. In production the studio
  // login comes from ADMIN_PASSWORD, or a random one printed once to the server log.
  const devOr = (fixed: string, label: string) => {
    if (!production) return fixed;
    const generated = randomBytes(12).toString("base64url");
    console.log(`[seed] Generated ${label} password: ${generated}  (shown once; change it from /account)`);
    return generated;
  };
  const adminEmail = process.env.ADMIN_EMAIL ?? "admin@justshipitanon.dev";
  const adminPassword = process.env.ADMIN_PASSWORD || devOr("shipit-admin", `studio (${adminEmail})`);
  const ins = (sql: string, ...p: SQLInputValue[]) => Number(db.prepare(sql).run(...p).lastInsertRowid);

  {
    const admin = ins(
      "INSERT INTO users (email, name, company, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)",
      adminEmail, "Studio Admin", "JustShipItAnon", hashSync(adminPassword, 10), now,
    );
    if (!demo) return;
    const client = ins(
      "INSERT INTO users (email, name, company, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'client', ?)",
      "client@example.com", "Demo Client", "Northwind Demo Co.", hashSync(devOr("shipit-client", "demo client (client@example.com)"), 10), now,
    );

    const p1 = ins(
      "INSERT INTO projects (name, summary, client_id, status, budget_cents, start_date, due_date, created_at, updated_at) VALUES (?, ?, ?, 'review', ?, ?, ?, ?, ?)",
      "Customer dashboard rebuild",
      "Replace the legacy reporting screens with a fast Next.js dashboard, SSO and CSV exports.",
      client, 350_000, isoDay(-21), isoDay(14), now - 21 * DAY, now - DAY,
    );
    const p2 = ins(
      "INSERT INTO projects (name, summary, client_id, status, budget_cents, start_date, due_date, created_at, updated_at) VALUES (?, ?, ?, 'building', ?, ?, ?, ?, ?)",
      "Marketing site refresh",
      "New landing page, pricing page and a CMS-backed blog.",
      client, 150_000, isoDay(-5), isoDay(25), now - 5 * DAY, now - 2 * DAY,
    );

    const ms = db.prepare("INSERT INTO milestones (project_id, title, due_date, done, position, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    [["Discovery & scope", -18, 1], ["Design system + wireframes", -10, 1], ["Core dashboard screens", -2, 1], ["SSO + exports", 6, 0], ["QA & launch", 14, 0]]
      .forEach(([t, d, done], i) => ms.run(p1, t as string, isoDay(d as number), done as number, i, now));
    [["Content & sitemap", -1, 1], ["Visual design", 8, 0], ["Build & CMS wiring", 18, 0], ["Launch", 25, 0]]
      .forEach(([t, d, done], i) => ms.run(p2, t as string, isoDay(d as number), done as number, i, now));

    const dl = db.prepare("INSERT INTO deliverables (project_id, title, notes, url, version, status, review_note, reviewed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    dl.run(p1, "Wireframes", "Low-fi flows for every dashboard screen.", "https://example.com/wireframes", 1, "approved", "Looks great, go ahead.", now - 12 * DAY, now - 13 * DAY);
    dl.run(p1, "Staging build", "All core screens live on staging. Login with your usual account.", "https://example.com/staging", 1, "changes_requested", "Charts on the revenue page need a date filter.", now - 4 * DAY, now - 5 * DAY);
    dl.run(p1, "Staging build", "Added the date range filter to every chart.", "https://example.com/staging", 2, "in_review", null, null, now - DAY);
    dl.run(p2, "Sitemap & copy doc", "Page list with draft copy for review.", "https://example.com/sitemap", 1, "in_review", null, null, now - DAY);

    const msg = db.prepare("INSERT INTO messages (project_id, user_id, body, created_at) VALUES (?, ?, ?, ?)");
    msg.run(p1, admin, "Kickoff done. Your tracking page will update every time we ship something.", now - 20 * DAY);
    msg.run(p1, client, "Perfect, thanks! The team is excited.", now - 20 * DAY + 3_600_000);
    msg.run(p1, admin, "v2 of the staging build is up with the date filter. Take a look when you can.", now - DAY);

    const inv = db.prepare("INSERT INTO invoices (project_id, title, amount_cents, status, due_date, paid_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    inv.run(p1, "Deposit (50%)", 175_000, "paid", isoDay(-14), now - 15 * DAY, now - 21 * DAY);
    inv.run(p1, "Final payment (50%)", 175_000, "sent", isoDay(14), null, now - DAY);
    inv.run(p2, "Deposit (50%)", 75_000, "sent", isoDay(3), null, now - 5 * DAY);

    const act = db.prepare("INSERT INTO activity (project_id, user_id, message, created_at) VALUES (?, ?, ?, ?)");
    act.run(p1, admin, "Project created", now - 21 * DAY);
    act.run(p1, admin, "Shipped Wireframes v1", now - 13 * DAY);
    act.run(p1, client, "Approved Wireframes v1", now - 12 * DAY);
    act.run(p1, admin, "Shipped Staging build v1", now - 5 * DAY);
    act.run(p1, client, "Requested changes on Staging build v1", now - 4 * DAY);
    act.run(p1, admin, "Shipped Staging build v2", now - DAY);
    act.run(p2, admin, "Project created", now - 5 * DAY);
    act.run(p2, admin, "Shipped Sitemap & copy doc v1", now - DAY);

    db.prepare("INSERT INTO leads (name, email, company, project_type, budget, timeline, details, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)")
      .run("Sample Lead", "lead@example.com", "Example Ventures", "MVP / new product", "$2k – $5k", "1–2 months", "We need a booking MVP for a small chain of studios. Web first, mobile later.", now - 3_600_000);
  }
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
