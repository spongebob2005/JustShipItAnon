/**
 * Attack checks: break-in attempts against a real production build of this app.
 *
 *   npm run security:attack      # builds, then runs this
 *
 * Starts `next start` on a spare port with a throwaway database in the OS temp folder (your data/
 * folder and any Turso database are never touched), plays two developers and their clients, tries the
 * things an attacker would, and exits non-zero if any check fails. It never contacts a deployed site,
 * or Google: a stand-in on the next port plays Google's sign-in.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../src/lib/password";
import { currentStep, totpCode } from "../src/lib/totp";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.ATTACK_PORT ?? 3199);
const BASE = `http://localhost:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "jsia-attack-"));
const DB_PATH = path.join(TMP, "attack.db");
const DEV = { email: "dev@attack.test", pw: "Dev-pass-one-123" };
const DEV2 = { email: "eve@attack.test", pw: "Dev-pass-two-123" };

/* ------------------------------------------------------------ stand-in Google */

// Google's two endpoints, faked: /auth sends the browser straight back with a code for `googleNext`,
// /token turns that code into an ID token. The app trusts the token endpoint (see src/lib/google.ts),
// so this tests everything the app does with a Google identity, without Google.
type GoogleWho = { sub: string; email: string; name: string; email_verified: boolean };
const GOOGLE_PORT = PORT + 1;
const GOOGLE = `http://localhost:${GOOGLE_PORT}`;
let googleNext: GoogleWho = { sub: "g-0", email: "nobody@attack.test", name: "Nobody", email_verified: true };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fakeGoogle = http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", GOOGLE);
    let body = "";
    for await (const chunk of req) body += chunk;
    if (url.pathname === "/auth") {
      const code = b64({ ...googleNext, nonce: url.searchParams.get("nonce") });
      res.writeHead(302, { Location: `${url.searchParams.get("redirect_uri")}?code=${code}&state=${url.searchParams.get("state")}` });
      return res.end();
    }
    if (url.pathname === "/token") {
      const claims = JSON.parse(Buffer.from(new URLSearchParams(body).get("code") ?? "", "base64url").toString() || "{}");
      const exp = Math.floor(Date.now() / 1000) + 300;
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id_token: [b64({ alg: "none" }), b64({ ...claims, iss: "https://accounts.google.com", aud: "attack-client", exp }), "x"].join(".") }));
    }
    res.writeHead(404);
    res.end();
  })
  .listen(GOOGLE_PORT);

/* ------------------------------------------------------------ tiny browser */

const manifestFile = path.join(ROOT, ".next/server/server-reference-manifest.json");
if (!fs.existsSync(manifestFile)) throw new Error("No production build found. Run `npm run security:attack`, which builds first.");
const ACTION: Record<string, string> = Object.fromEntries(
  Object.entries(JSON.parse(fs.readFileSync(manifestFile, "utf8")).node as Record<string, { exportedName: string }>).map(([id, v]) => [v.exportedName, id]),
);

class Jar {
  c: Record<string, string> = {};
  expires: Record<string, string> = {};
  header() {
    return Object.entries(this.c).map(([k, v]) => `${k}=${v}`).join("; ");
  }
  take(res: Response) {
    for (const sc of res.headers.getSetCookie()) {
      const [kv, ...attrs] = sc.split(";");
      const i = kv.indexOf("=");
      const k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
      const exp = attrs.find((a) => /^\s*expires=/i.test(a))?.split("=")[1];
      if (!v || (exp && new Date(exp).getTime() < Date.now())) delete this.c[k];
      else {
        this.c[k] = v;
        if (exp) this.expires[k] = exp;
      }
    }
  }
  clone() {
    const j = new Jar();
    j.c = { ...this.c };
    return j;
  }
}

type Reply = { status: number; text: string; redirect: string | null };
const randomIp = () => `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}`;

/** Calls a server action exactly as the browser does. `withState` for (prevState, formData) actions. */
async function act(
  name: string,
  fields: Record<string, string | number>,
  o: { jar?: Jar; page?: string; withState?: boolean; origin?: string; ip?: string } = {},
): Promise<Reply> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(`_1_${k}`, String(v));
  fd.append("0", JSON.stringify(o.withState ? [{}, "$K1"] : ["$K1"])); // root last: React resolves it on arrival
  const res = await fetch(BASE + (o.page ?? "/"), {
    method: "POST",
    redirect: "manual",
    headers: {
      "Next-Action": ACTION[name],
      Accept: "text/x-component",
      Origin: o.origin ?? BASE,
      "x-forwarded-for": o.ip ?? randomIp(),
      ...(o.jar ? { Cookie: o.jar.header() } : {}),
    },
    body: fd,
  });
  o.jar?.take(res);
  return { status: res.status, text: await res.text(), redirect: res.headers.get("x-action-redirect") };
}

async function page(p: string, jar?: Jar) {
  const res = await fetch(BASE + p, { redirect: "manual", headers: jar ? { Cookie: jar.header() } : {} });
  jar?.take(res);
  return { status: res.status, location: res.headers.get("location"), text: await res.text() };
}

const login = (email: string, password: string, jar = new Jar()) =>
  act("login", { email, password }, { jar, page: "/login", withState: true }).then((r) => ({ jar, r }));
const errorOf = (r: Reply) => r.text.match(/"error":"([^"]+)"/)?.[1] ?? "";
const messageOf = (r: Reply) => r.text.match(/"message":"([^"]+)"/)?.[1] ?? "";

/** "Continue with Google" from `start`, as `who`: follows the hops and returns where the app lands. */
async function viaGoogle(start: string, who: GoogleWho, jar = new Jar()) {
  googleNext = who;
  const first = await page(start, jar);
  if (!first.location?.startsWith(GOOGLE)) return { jar, location: first.location ?? "" };
  const back = (await fetch(first.location, { redirect: "manual" })).headers.get("location") ?? "";
  const done = await page(back.replace(BASE, ""), jar);
  return { jar, location: done.location ?? "" };
}

/* ------------------------------------------------------------ reporting */

let failures = 0;
const section = (t: string) => console.log(`\n\x1b[1m${t}\x1b[0m`);
function check(ok: boolean, name: string, detail = "") {
  if (!ok) failures++;
  console.log(`  ${ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗"} ${name}${detail ? ` (${detail})` : ""}\x1b[0m`);
}

/* ------------------------------------------------------------ server */

const server = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(PORT)], {
  cwd: ROOT,
  env: {
    ...process.env,
    NODE_ENV: "production",
    APP_URL: BASE,
    DATABASE_PATH: DB_PATH,
    TRUSTED_PROXY_HOPS: "1",
    TURSO_DATABASE_URL: "",
    TURSO_AUTH_TOKEN: "",
    RESEND_API_KEY: "",
    BREVO_API_KEY: "",
    BREVO_SENDER: "",
    GMAIL_ADDRESS: "",
    GMAIL_APP_PASSWORD: "",
    DODO_PAYMENTS_API_KEY: "",
    GOOGLE_CLIENT_ID: "attack-client",
    GOOGLE_CLIENT_SECRET: "attack-secret",
    GOOGLE_OAUTH_AUTHORIZE_URL: `${GOOGLE}/auth`,
    GOOGLE_OAUTH_TOKEN_URL: `${GOOGLE}/token`,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));
const stop = () => {
  server.kill();
  fakeGoogle.close();
  fs.rmSync(TMP, { recursive: true, force: true });
};

async function main() {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(BASE + "/login")).ok) break;
    } catch {}
    if (i > 60) throw new Error(`Server didn't start:\n${serverLog}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  // The app creates its database on the first query (the first sign-in), so open it lazily.
  let db: DatabaseSync | null = null;
  const q = <T = Record<string, number | string | null>>(sql: string, ...p: (string | number)[]) => (db ??= new DatabaseSync(DB_PATH, { readOnly: true, timeout: 5000 })).prepare(sql).get(...p) as T;
  /** The token in the newest emailed /verify or /reset link to this address. */
  const lastLink = (email: string, kind: string) =>
    String(q("SELECT body_text AS t FROM emails WHERE to_email = ? ORDER BY id DESC LIMIT 1", email)?.t ?? "").match(new RegExp(`/${kind}\\?token=([A-Za-z0-9_-]+)`))?.[1] ?? "";
  /**
   * Waits for `count()` to reach `expected`, then a moment longer so an extra email would show too.
   * Emails go out after the reply, and a busy CI machine can stall for seconds, so a fixed pause isn't enough.
   */
  const settled = async (count: () => number, expected: number) => {
    for (let i = 0; i < 200 && count() < expected; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 300));
    return count();
  };
  /** Waits (up to 20 s) for a newer emailed link than `previous`: some emails go out just after the reply. */
  const nextLink = async (email: string, kind: string, previous = "") => {
    for (let i = 0; i < 200; i++) {
      const t = lastLink(email, kind);
      if (t && t !== previous) return t;
      await new Promise((r) => setTimeout(r, 100));
    }
    return "";
  };
  /** For the few checks that must change the database behind the app's back (e.g. to age a link). */
  const write = (sql: string, ...p: (string | number)[]) => {
    const w = new DatabaseSync(DB_PATH, { timeout: 5000 });
    w.prepare(sql).run(...p);
    w.close();
  };
  const snapshotOf = (projectId: number) =>
    JSON.stringify([
      q("SELECT name, status, client_id, developer_id FROM projects WHERE id = ?", projectId),
      q("SELECT COUNT(*) n, GROUP_CONCAT(done) d FROM milestones WHERE project_id = ?", projectId),
      q("SELECT COUNT(*) n, GROUP_CONCAT(status) s FROM deliverables WHERE project_id = ?", projectId),
      q("SELECT COUNT(*) n, GROUP_CONCAT(status) s FROM invoices WHERE project_id = ?", projectId),
      q("SELECT COUNT(*) n FROM messages WHERE project_id = ?", projectId),
    ]);

  /* ---------- accounts ---------- */
  // Sign-up and invites are checked in their own sections; here the accounts are written straight into
  // the throwaway database (after the app has created it) so every section starts from the same people.
  await login("nobody@attack.test", "warm-up"); // the first query creates the tables
  const seed = new DatabaseSync(DB_PATH, { timeout: 5000 });
  const addUser = async (email: string, name: string, pw: string, developer: boolean) => {
    seed.prepare(
      "INSERT INTO users (email, name, password_hash, role, created_at, is_developer, email_verified_at, terms_accepted_at) VALUES (?, ?, ?, 'client', ?, ?, ?, ?)",
    ).run(email, name, await hashPassword(pw), Date.now(), developer ? 1 : 0, Date.now(), Date.now());
    return Number((seed.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number }).id);
  };
  const link = (developerId: number, clientId: number) =>
    seed.prepare("INSERT INTO developer_clients (developer_id, client_id, created_at) VALUES (?, ?, ?)").run(developerId, clientId, Date.now());
  const devId = await addUser(DEV.email, "Dana Dev", DEV.pw, true);
  const dev2Id = await addUser(DEV2.email, "Eve Dev", DEV2.pw, true);
  async function makeClient(name: string, email: string, developerId = devId) {
    const pw = `Client-pass-${name}-123`;
    const id = await addUser(email, name, pw, false);
    link(developerId, id);
    return { jar: (await login(email, pw)).jar, id, email, pw };
  }
  const A = await makeClient("Alice", "alice@attack.test");
  const B = await makeClient("Bob", "bob@attack.test");
  const F = await makeClient("Frank", "frank@attack.test", dev2Id);
  const C = await makeClient("Carol", "carol@attack.test");
  seed.close();
  const D = await login(DEV.email, DEV.pw);
  const admin = D.jar; // the developer who runs Alice's project
  const E = await login(DEV2.email, DEV2.pw); // another developer, with a client of her own

  /* ---------- setup: project, invoice, deliverable ---------- */
  await act("createProject", { name: "Alice site", client_id: A.id, status: "building", milestones: "Design\nBuild" }, { jar: admin, page: "/studio/projects/new" });
  const pid = Number(q("SELECT id FROM projects WHERE client_id = ?", A.id)?.id);
  await act("createInvoice", { project_id: pid, title: "Deposit", amount: "500", send: "on" }, { jar: admin, page: `/studio/projects/${pid}` });
  const inv = Number(q("SELECT id FROM invoices WHERE project_id = ?", pid)?.id);
  await act("shipDeliverable", { project_id: pid, title: "Homepage", url: "https://example.com", notes: "v1" }, { jar: admin, page: `/studio/projects/${pid}` });
  const del = Number(q("SELECT id FROM deliverables WHERE project_id = ?", pid)?.id);
  const mil = Number(q("SELECT id FROM milestones WHERE project_id = ?", pid)?.id);
  check(Boolean(pid && inv && del && mil), "test data created");
  check(Number(q("SELECT developer_id AS d FROM projects WHERE id = ?", pid)?.d) === devId, "a new project belongs to the developer who made it");

  /* ---------- areas ---------- */
  section("Developer and client areas");
  check(/\/studio/.test(D.r.redirect ?? ""), "a developer signs in to /studio", D.r.redirect ?? "no redirect");
  check(/\/portal/.test((await login(A.email, A.pw)).r.redirect ?? ""), "a client signs in to /portal");
  const devCookieDays = (new Date(admin.expires.jsia_session ?? 0).getTime() - Date.now()) / 86_400_000;
  check(devCookieDays > 29 && devCookieDays <= 30.01, "sessions last 30 days", `${devCookieDays.toFixed(1)} days`);
  for (const p of ["/admin", "/admin/clients", "/admin/outbox", "/admin/leads", `/admin/projects/${pid}`]) {
    check((await page(p)).status === 404 && (await page(p, A.jar)).status === 404 && (await page(p, admin)).status === 404, `${p} is gone for everyone`);
  }
  {
    const r = await page("/studio", A.jar);
    check(r.status === 307 && /\/portal/.test(r.location ?? ""), "a client opening /studio is sent to /portal", `${r.status} ${r.location}`);
  }
  for (const p of ["/studio", "/portal", "/account", `/invoices/${inv}`]) {
    const r = await page(p);
    check(r.status === 307 && /\/login/.test(r.location ?? ""), `stranger: ${p} asks to sign in`);
  }

  /* ---------- one developer, another's work ---------- */
  section("Developers only see their own work");
  {
    for (const p of [`/studio/projects/${pid}`, `/invoices/${inv}`, `/portal/projects/${pid}`]) {
      const r = await page(p, E.jar);
      check(r.status === 404 && !r.text.includes("Alice site"), `eve can't open dana's ${p}`, String(r.status));
    }
    check(!(await page("/studio", E.jar)).text.includes("Alice site"), "dana's project isn't in eve's list");
    const before = snapshotOf(pid);
    const tries: [string, Record<string, string | number>, boolean?][] = [
      ["updateProject", { id: pid, name: "eve was here", client_id: A.id, status: "done" }],
      ["deleteProject", { id: pid }],
      ["addMilestone", { project_id: pid, title: "eve" }],
      ["toggleMilestone", { id: mil }],
      ["deleteMilestone", { id: mil }],
      ["shipDeliverable", { project_id: pid, title: "evil", url: "https://evil.test" }],
      ["deleteDeliverable", { id: del }],
      ["reviewDeliverable", { id: del, decision: "approved" }],
      ["createInvoice", { project_id: pid, title: "Fake", amount: "1", send: "on" }],
      ["setInvoiceStatus", { id: inv, status: "paid" }],
      ["deleteInvoice", { id: inv }],
      ["postMessage", { project_id: pid, body: "eve" }, true],
    ];
    for (const [name, fields, withState] of tries) await act(name, fields, { jar: E.jar, page: "/studio", withState });
    check(snapshotOf(pid) === before, `eve's ${tries.length} attempts on dana's project, by project, milestone, deliverable and invoice id, change nothing`);
    await act("createProject", { name: "Poached", client_id: A.id, status: "building" }, { jar: E.jar, page: "/studio/projects/new" });
    check(!q("SELECT id FROM projects WHERE name = 'Poached'"), "eve can't open a project for dana's client");
    await act("createProject", { name: "Eve job", client_id: F.id, status: "building" }, { jar: E.jar, page: "/studio/projects/new" });
    check(Number(q("SELECT developer_id AS d FROM projects WHERE name = 'Eve job'")?.d) === dev2Id, "eve can open a project for her own client");
  }

  /* ---------- developer sign-up ---------- */
  section("Developer sign-up and email confirmation");
  {
    const users = () => Number(q("SELECT COUNT(*) AS n FROM users").n);
    const NIA = { name: "Nia New", email: "nia@attack.test", password: "Nia-pass-12345" };
    const before = users();
    const noTerms = await act("signUp", NIA, { page: "/signup", withState: true });
    check(/terms/i.test(errorOf(noTerms)) && users() === before, "sign-up without accepting the terms is refused", errorOf(noTerms));
    // Someone signs up first with Nia's address and their own password; then Nia signs up for real.
    const ok = await act("signUp", { name: "Squatter", email: NIA.email, password: "Squatter-pass-123", terms: "on" }, { page: "/signup", withState: true });
    const squatterLink = lastLink(NIA.email, "verify");
    check(users() === before, "sign-up creates no account until the email is confirmed");
    check(!(await login(NIA.email, "Squatter-pass-123")).r.redirect, "…so nobody can sign in with an unconfirmed sign-up");
    const mail = String(q("SELECT body_text AS t FROM emails WHERE to_email = ? ORDER BY id DESC LIMIT 1", NIA.email)?.t ?? "");
    check(!mail.includes("Squatter"), "the confirmation email doesn't repeat the name typed into the form");
    await act("signUp", { ...NIA, terms: "on" }, { page: "/signup", withState: true });
    const token = lastLink(NIA.email, "verify");
    check(token.length >= 40 && token !== squatterLink, "each sign-up gets its own confirmation link");

    const devBefore = JSON.stringify(q("SELECT name, password_hash, is_developer FROM users WHERE email = ?", DEV.email));
    const dup = await act("signUp", { name: "Imposter", email: DEV.email.toUpperCase(), password: "Other-pass-12345", terms: "on" }, { page: "/signup", withState: true });
    check(
      messageOf(dup) !== "" && messageOf(dup) === messageOf(ok) && !/redirect/.test(dup.redirect ?? ""),
      "signing up with a taken email gets the same reply as a new one",
      `${messageOf(ok)} | ${messageOf(dup)}`,
    );
    check(JSON.stringify(q("SELECT name, password_hash, is_developer FROM users WHERE email = ?", DEV.email)) === devBefore, "…and changes nothing on that account");

    const wrong = await act("confirmEmail", { token: token.slice(0, -2) + "xx", password: NIA.password }, { page: "/verify", withState: true });
    check(Boolean(errorOf(wrong)) && users() === before, "a wrong link confirms nothing");
    // Nia opens the squatter's email by mistake: her own password doesn't fit it, so nothing is created.
    const mixUp = await act("confirmEmail", { token: squatterLink, password: NIA.password }, { page: "/verify", withState: true });
    check(/password/i.test(errorOf(mixUp)) && users() === before, "a sign-up's link needs the password chosen in that sign-up", errorOf(mixUp));
    const noPw = await act("confirmEmail", { token }, { page: "/verify", withState: true });
    check(Boolean(errorOf(noPw)) && users() === before, "…so the link alone confirms nothing");
    await act("confirmEmail", { token, password: NIA.password }, { page: "/verify", withState: true });
    const nia = q("SELECT id, name, is_developer, email_verified_at, terms_accepted_at FROM users WHERE email = ?", NIA.email);
    check(
      nia?.name === NIA.name && nia.is_developer === 1 && Number(nia.email_verified_at) > 0 && Number(nia.terms_accepted_at) > 0,
      "the link creates a confirmed developer account that accepted the terms",
    );
    const s = await login(NIA.email, NIA.password);
    check((await page("/studio", s.jar)).status === 200, "…which signs in with the password chosen in that sign-up and opens /studio");
    check(!(await login(NIA.email, "Squatter-pass-123")).r.redirect, "the earlier sign-up's password doesn't work on it");
    const late = await act("confirmEmail", { token: squatterLink, password: "Squatter-pass-123" }, { page: "/verify", withState: true });
    check(Boolean(errorOf(late)) && !(await login(NIA.email, "Squatter-pass-123")).r.redirect, "…and its link can't take the account over afterwards", errorOf(late));
    const again = await act("confirmEmail", { token, password: NIA.password }, { page: "/verify", withState: true });
    check(/expired|used/i.test(errorOf(again)), "the link works once", errorOf(again));

    // The guard still stands for any account without a confirmed address.
    write("UPDATE users SET email_verified_at = NULL WHERE email = ?", NIA.email);
    for (const p of ["/studio", "/portal"]) {
      const r = await page(p, s.jar);
      check(r.status === 307 && /\/verify/.test(r.location ?? ""), `an unconfirmed account opening ${p} is sent to /verify`, `${r.status} ${r.location}`);
    }
    write("UPDATE users SET email_verified_at = ? WHERE email = ?", Date.now(), NIA.email);

    const ip = "10.77.77.77";
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        act("signUp", { name: `Spam ${i}`, email: `spam${i}@attack.test`, password: "Spam-pass-12345", terms: "on" }, { page: "/signup", withState: true, ip }),
      ),
    );
    const made = Number(q("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'spam%@attack.test'").n);
    check(made <= 5, "20 sign-ups from one IP make at most 5 accounts", `${made} made`);
  }

  /* ---------- forgot password ---------- */
  section("Forgot password");
  {
    const emails = () => Number(q("SELECT COUNT(*) AS n FROM emails").n);
    const sent = emails();
    const unknown = await act("requestPasswordReset", { email: "ghost@attack.test" }, { page: "/forgot", withState: true });
    await new Promise((r) => setTimeout(r, 1000));
    check(emails() === sent, "nothing is emailed for an unknown address");
    const known = await act("requestPasswordReset", { email: F.email }, { page: "/forgot", withState: true });
    check(messageOf(known) !== "" && messageOf(known) === messageOf(unknown), "…and the reply is the same as for a known one", messageOf(unknown));
    const token = await nextLink(F.email, "reset");
    const ttl = Number(q("SELECT MAX(expires_at) AS e FROM email_tokens WHERE purpose = 'reset'")?.e) - Date.now();
    check(token.length >= 40 && ttl > 55 * 60_000 && ttl <= 60 * 60_000, "a reset link is emailed, good for an hour", `${Math.round(ttl / 60_000)} min`);
    check((await page("/portal", F.jar)).status === 200, "frank is signed in somewhere before the reset");
    const mismatch = await act("resetPassword", { token, password: "Frank-new-pass-123", confirm: "Frank-other-123" }, { page: "/reset", withState: true });
    check(Boolean(errorOf(mismatch)) && (await login(F.email, F.pw)).r.redirect !== null, "a failed attempt (passwords differ) keeps the old password and the link");
    await act("resetPassword", { token, password: "Frank-new-pass-123", confirm: "Frank-new-pass-123" }, { page: "/reset", withState: true });
    check(/\/portal/.test((await login(F.email, "Frank-new-pass-123")).r.redirect ?? ""), "the link sets a new password");
    check(!(await login(F.email, F.pw)).r.redirect, "…the old one stops working");
    check((await page("/portal", F.jar)).status !== 200, "…and every old session is signed out");
    const again = await act("resetPassword", { token, password: "Frank-third-123", confirm: "Frank-third-123" }, { page: "/reset", withState: true });
    check(/expired|used/i.test(errorOf(again)), "the link works once", errorOf(again));

    await act("requestPasswordReset", { email: F.email }, { page: "/forgot", withState: true });
    const late = await nextLink(F.email, "reset", token);
    write("UPDATE email_tokens SET expires_at = ? WHERE purpose = 'reset'", Date.now() - 1);
    const lateTry = await act("resetPassword", { token: late, password: "Frank-late-pass-123", confirm: "Frank-late-pass-123" }, { page: "/reset", withState: true });
    check(/expired|used/i.test(errorOf(lateTry)) && !(await login(F.email, "Frank-late-pass-123")).r.redirect, "an expired link does nothing");

    // Clients the upgrade left without a password (it was one the studio had issued) get a link when they try to sign in.
    write("UPDATE users SET password_hash = 'none', password_reset_required = 1 WHERE email = ?", "nia@attack.test");
    const tried = await login("nia@attack.test", "Nia-pass-12345");
    const niaLink = await nextLink("nia@attack.test", "reset");
    check(!tried.r.redirect && Boolean(niaLink), "an account waiting for a new password gets a set-password link when it tries to sign in");
    await act("resetPassword", { token: niaLink, password: "Nia-new-pass-123", confirm: "Nia-new-pass-123" }, { page: "/reset", withState: true });
    check(
      Number(q("SELECT password_reset_required AS r FROM users WHERE email = ?", "nia@attack.test")?.r) === 0 &&
        Boolean((await login("nia@attack.test", "Nia-new-pass-123")).r.redirect),
      "…and can sign in after setting one",
    );
  }

  /* ---------- invites ---------- */
  section("Invites");
  {
    const inviteLink = (email: string) =>
      String(q("SELECT body_text AS t FROM emails WHERE to_email = ? ORDER BY id DESC LIMIT 1", email)?.t ?? "").match(/\/invite\/([A-Za-z0-9_-]{43})/)?.[1] ?? "";
    const linked = (devId: number, clientId: number) => Boolean(q("SELECT 1 AS ok FROM developer_clients WHERE developer_id = ? AND client_id = ?", devId, clientId));
    const invite = (jar: Jar, name: string, email: string) => act("inviteClient", { name, email }, { jar, page: "/studio/clients", withState: true });

    check(!("createClient" in ACTION) && !("resetClientPassword" in ACTION) && !("convertLead" in ACTION), "no action lets a developer create a client's password or reset one");
    const self = await invite(admin, "Me", DEV.email);
    check(/yourself/i.test(errorOf(self)) && !inviteLink(DEV.email), "a developer can't invite their own email", errorOf(self));

    // Eve invites Bob (who has an account, as Dana's client) and a stranger: she learns nothing from either reply.
    const known = await invite(E.jar, "Robert", B.email);
    const fresh = await invite(E.jar, "Gina", "gina@attack.test");
    check(
      messageOf(known) !== "" && messageOf(known).replace(B.email, "X") === messageOf(fresh).replace("gina@attack.test", "X"),
      "inviting an email that has an account gets the same reply as one that doesn't",
      `${messageOf(known)} | ${messageOf(fresh)}`,
    );
    const evePage = (await page("/studio/clients", E.jar)).text;
    check(evePage.includes("Robert") && !evePage.includes("Bob"), "…and her Clients page shows only what she typed until the invite is accepted");

    // A new person accepts: sets a password, accepts the terms, and lands in their portal.
    const ginaToken = inviteLink("gina@attack.test");
    check((await page(`/invite/${ginaToken}`)).status === 200, "the invite link opens");
    const noTerms = await act("acceptInvite", { token: ginaToken, name: "Gina", password: "Gina-pass-12345" }, { page: `/invite/${ginaToken}`, withState: true });
    check(/terms/i.test(errorOf(noTerms)) && !q("SELECT id FROM users WHERE email = 'gina@attack.test'"), "accepting as a new account needs the terms", errorOf(noTerms));
    const posing = await act("acceptInvite", { token: ginaToken, name: "\u0408ust \u0405hip \u0406t Support", password: "Gina-pass-12345", terms: "on" }, { page: `/invite/${ginaToken}`, withState: true });
    check(/JustShipItAnon/.test(errorOf(posing)) && !q("SELECT id FROM users WHERE email = 'gina@attack.test'"), "a new client can't take a name that passes for the site", errorOf(posing));
    const gJar = new Jar();
    const g = await act("acceptInvite", { token: ginaToken, name: "Gina", password: "Gina-pass-12345", terms: "on" }, { jar: gJar, page: `/invite/${ginaToken}`, withState: true });
    const gina = q("SELECT id, is_developer, email_verified_at, terms_accepted_at FROM users WHERE email = 'gina@attack.test'");
    check(
      Boolean(gina) && gina.is_developer === 0 && Number(gina.email_verified_at) > 0 && Number(gina.terms_accepted_at) > 0 && linked(dev2Id, Number(gina.id)),
      "…creates a confirmed client account linked to that developer",
    );
    check(/\/portal/.test(g.redirect ?? "") && (await page("/portal", gJar)).status === 200, "…and signs them in to /portal");
    const reuse = await act("acceptInvite", { token: ginaToken, name: "Again", password: "Again-pass-12345", terms: "on" }, { page: `/invite/${ginaToken}`, withState: true });
    check(Boolean(errorOf(reuse)), "the link works once", errorOf(reuse));

    // Bob's invite, opened while signed in as someone else, links nothing.
    const bobToken = inviteLink(B.email);
    check(!linked(dev2Id, C.id), "carol (signed in, dana's client) isn't eve's client");
    const wrongPage = (await page(`/invite/${bobToken}`, C.jar)).text;
    check(/another email/i.test(wrongPage), "opening an invite signed in as another account says it's for another email");
    await act("acceptInvite", { token: bobToken }, { jar: C.jar, page: `/invite/${bobToken}`, withState: true });
    check(!linked(dev2Id, C.id), "…and accepting it there links nothing");
    const asNew = await act("acceptInvite", { token: bobToken, name: "Bob 2", password: "Bob-two-pass-123", terms: "on" }, { page: `/invite/${bobToken}`, withState: true });
    check(Boolean(errorOf(asNew)) && Number(q("SELECT COUNT(*) AS n FROM users WHERE email = ?", B.email).n) === 1 && !linked(dev2Id, B.id), "an invite to an existing account can't make a second account or skip signing in");
    await act("acceptInvite", { token: bobToken }, { jar: B.jar, page: `/invite/${bobToken}`, withState: true });
    check(linked(dev2Id, B.id) && linked(devId, B.id), "the invited account, signed in, accepts and now works with both developers");

    // Cancelled and expired invites do nothing.
    await invite(admin, "Hal", "hal@attack.test");
    const halToken = inviteLink("hal@attack.test");
    await act("cancelInvite", { email: "hal@attack.test" }, { jar: admin, page: "/studio/clients" });
    const cancelled = await act("acceptInvite", { token: halToken, name: "Hal", password: "Hal-pass-123456", terms: "on" }, { page: `/invite/${halToken}`, withState: true });
    check(Boolean(errorOf(cancelled)) && !q("SELECT id FROM users WHERE email = 'hal@attack.test'"), "a cancelled invite does nothing");
    await invite(admin, "Ivy", "ivy@attack.test");
    const ivyToken = inviteLink("ivy@attack.test");
    const ttl = Number(q("SELECT expires_at AS e FROM invites WHERE email = 'ivy@attack.test' AND cancelled_at IS NULL")?.e) - Date.now();
    check(ttl > 6.9 * 86_400_000 && ttl <= 7 * 86_400_000, "invites last 7 days", `${(ttl / 86_400_000).toFixed(2)} days`);
    write("UPDATE invites SET expires_at = ? WHERE email = 'ivy@attack.test'", Date.now() - 1);
    const expired = await act("acceptInvite", { token: ivyToken, name: "Ivy", password: "Ivy-pass-123456", terms: "on" }, { page: `/invite/${ivyToken}`, withState: true });
    check(Boolean(errorOf(expired)) && !q("SELECT id FROM users WHERE email = 'ivy@attack.test'"), "an expired invite does nothing");
    await act("cancelInvite", { email: "gina@attack.test" }, { jar: E.jar, page: "/studio/clients" });
    check(linked(dev2Id, Number(gina?.id)), "cancelling never undoes an accepted invite");
    await act("cancelInvite", { email: "robert-not-mine@attack.test" }, { jar: admin, page: "/studio/clients" });

    // Dana accepts Eve's invite: Eve's project for her shows in Dana's portal, never in her studio.
    await invite(E.jar, "Dana", DEV.email);
    await act("acceptInvite", { token: inviteLink(DEV.email) }, { jar: admin, page: "/invite", withState: true });
    check(linked(dev2Id, devId), "a developer can accept another developer's invite");
    await act("createProject", { name: "Eve builds for Dana", client_id: devId, status: "building" }, { jar: E.jar, page: "/studio/projects/new" });
    const crossId = Number(q("SELECT id FROM projects WHERE name = 'Eve builds for Dana'")?.id);
    const studioHtml = (await page("/studio", admin)).text;
    check(crossId > 0 && !studioHtml.includes("Eve builds for Dana") && (await page(`/studio/projects/${crossId}`, admin)).status === 404, "…and that project never shows in her own studio");
    check((await page("/portal", admin)).text.includes("Eve builds for Dana") && (await page(`/portal/projects/${crossId}`, admin)).status === 200, "…only in her portal");
    check(/Portal/.test(studioHtml) && /aria-label="Switch side"/.test(studioHtml), "…and she gets a Studio/Portal switch");
    await act("updateProject", { id: crossId, name: "Dana was here", client_id: devId, status: "done" }, { jar: admin, page: "/studio" });
    check(q("SELECT name FROM projects WHERE id = ?", crossId)?.name === "Eve builds for Dana", "…where she can't change it as if it were hers");
  }

  /* ---------- one client, another's data ---------- */
  section("Clients only see their own work");
  for (const p of [`/portal/projects/${pid}`, `/invoices/${inv}`]) {
    const r = await page(p, B.jar);
    check(r.status === 404 && !r.text.includes("Alice site"), `bob can't open alice's ${p}`, String(r.status));
  }
  {
    const before = Number(q("SELECT COUNT(*) AS n FROM messages").n);
    await act("postMessage", { project_id: pid, body: "hi from bob" }, { jar: B.jar, page: "/portal", withState: true });
    check(Number(q("SELECT COUNT(*) AS n FROM messages").n) === before, "bob can't post in alice's thread");
    await act("reviewDeliverable", { id: del, decision: "approved" }, { jar: B.jar, page: "/portal" });
    check(q("SELECT status FROM deliverables WHERE id = ?", del).status === "in_review", "bob can't approve alice's deliverable");
  }

  /* ---------- studio-only actions ---------- */
  section("Developer-only actions refuse clients and strangers");
  // Alice has asked dana for another project; nobody but dana may answer it.
  const w = new DatabaseSync(DB_PATH, { timeout: 5000 });
  const request = Number(w.prepare("INSERT INTO project_requests (client_id, developer_id, name, details, created_at, expires_at) VALUES (?, ?, 'Second site', 'Another site, please.', ?, ?)")
    .run(A.id, devId, Date.now(), Date.now() + 14 * 86_400_000).lastInsertRowid);
  w.close();
  const requestStatus = () => q<{ status: string }>("SELECT status FROM project_requests WHERE id = ?", request).status;
  const snapshot = () =>
    JSON.stringify([
      requestStatus(),
      q("SELECT (SELECT COUNT(*) FROM projects) p, (SELECT COUNT(*) FROM developer_clients) c, (SELECT COUNT(*) FROM developer_profiles) d, (SELECT COUNT(*) FROM profile_handles) h, (SELECT COUNT(*) FROM reports) r"),
      q("SELECT name, status, client_id FROM projects WHERE id = ?", pid),
      q("SELECT status, amount_cents FROM invoices WHERE id = ?", inv),
      q("SELECT (SELECT COUNT(*) FROM invoices) i, (SELECT COUNT(*) FROM deliverables) d, (SELECT COUNT(*) FROM milestones) m, (SELECT COUNT(*) FROM users) u"),
      q("SELECT password_hash FROM users WHERE id = ?", B.id),
      q("SELECT totp_pending FROM users WHERE id = ?", devId),
    ]);
  const attempts: [string, Record<string, string | number>, boolean?][] = [
    ["setInvoiceStatus", { id: inv, status: "paid" }],
    ["deleteInvoice", { id: inv }],
    ["createInvoice", { project_id: pid, title: "Fake", amount: "1", send: "on" }],
    ["updateProject", { id: pid, name: "pwned", client_id: B.id, status: "done" }],
    ["deleteProject", { id: pid }],
    ["addMilestone", { project_id: pid, title: "x" }],
    ["shipDeliverable", { project_id: pid, title: "evil", url: "https://evil.test" }],
    ["deleteDeliverable", { id: del }],
    ["startTwoStep", {}, true],
    ["acceptRequest", { id: request }, true],
    ["declineRequest", { id: request, note: "no" }, true],
    ["reportRequest", { id: request, reason: "spam", details: "" }, true],
    ["saveProfile", { handle: "not-a-dev", headline: "Pwned", public: "on", taking: "on" }, true],
  ];
  for (const [who, jar] of [["alice (own project)", A.jar], ["bob", B.jar], ["stranger", undefined]] as const) {
    let unchanged = 0;
    for (const [name, fields, withState] of attempts) {
      const before = snapshot();
      await act(name, fields, { jar, page: "/portal", withState });
      if (snapshot() === before) unchanged++;
      else check(false, `${who}: ${name} changed something`);
    }
    check(unchanged === attempts.length, `${who}: all ${attempts.length} developer actions change nothing`);
  }

  for (const [who, jar] of [["bob", B.jar], ["a stranger", undefined]] as const) {
    await act("withdrawRequest", { id: request }, { jar, page: "/portal" });
    check(requestStatus() === "waiting", `${who} can't withdraw alice's request`);
  }

  /* ---------- CSRF, XSS ---------- */
  section("Forged requests and injected scripts");
  {
    const before = Number(q("SELECT COUNT(*) AS n FROM messages").n);
    await act("postMessage", { project_id: pid, body: "csrf" }, { jar: A.jar, page: "/portal", origin: "https://evil.example", withState: true });
    check(Number(q("SELECT COUNT(*) AS n FROM messages").n) === before, "an action posted from another site is refused");
    await act("withdrawRequest", { id: request }, { jar: A.jar, page: "/portal", origin: "https://evil.example" });
    await act("acceptRequest", { id: request }, { jar: admin, page: "/studio/requests", origin: "https://evil.example", withState: true });
    check(requestStatus() === "waiting", "so are answering and withdrawing a project request");
    await act("withdrawRequest", { id: request }, { jar: A.jar, page: "/portal" });
    check(requestStatus() === "withdrawn", "which its sender can do from the site itself", requestStatus());
    const payload = `<img src=x onerror=alert(1)><script>alert(2)</script>`;
    await act("postMessage", { project_id: pid, body: payload }, { jar: A.jar, page: "/portal", withState: true });
    await act("updateProfile", { name: payload, company: payload }, { jar: A.jar, page: "/account", withState: true });
    const html = (await page(`/studio/projects/${pid}`, admin)).text;
    check(!html.includes("<script>alert(2)</script>") && !html.includes("<img src=x onerror"), "messages and names render as text, not HTML");
  }

  /* ---------- payment records ---------- */
  section("Payment records can't be undone by mistake");
  {
    const page_ = `/studio/projects/${pid}`;
    const newInvoice = async (title: string) => {
      await act("createInvoice", { project_id: pid, title, amount: "300", send: "on" }, { jar: admin, page: page_ });
      return Number(q("SELECT id FROM invoices WHERE project_id = ? AND title = ?", pid, title).id);
    };
    // Paid through checkout: what the webhook writes (payments.ts settlePayment).
    const online = await newInvoice("Paid online");
    // The server may still be writing (the invoice email); wait for its lock instead of failing.
    const w = new DatabaseSync(DB_PATH, { timeout: 5000 });
    w.prepare("UPDATE invoices SET status = 'paid', paid_at = ?, paid_via = 'online', payment_id = 'pay_attack' WHERE id = ?").run(Date.now(), online);
    w.close();
    const state = (id: number) => q<{ status: string; paid_via: string | null } | undefined>("SELECT status, paid_via FROM invoices WHERE id = ?", id);

    await act("setInvoiceStatus", { id: online, status: "sent" }, { jar: admin, page: page_ });
    check(state(online)?.status === "paid" && state(online)?.paid_via === "online", "an invoice paid online can't be moved back to sent (the client could pay twice)", JSON.stringify(state(online)));
    await act("setInvoiceStatus", { id: online, status: "draft" }, { jar: admin, page: page_ });
    check(state(online)?.status === "paid", "…or back to draft", JSON.stringify(state(online)));
    await act("deleteInvoice", { id: online }, { jar: admin, page: page_ });
    check(Boolean(state(online)), "an invoice paid online can't be deleted");

    // A payment the studio recorded by hand can still be corrected.
    const manual = await newInvoice("Paid by hand");
    await act("setInvoiceStatus", { id: manual, status: "paid" }, { jar: admin, page: page_ });
    await act("setInvoiceStatus", { id: manual, status: "sent" }, { jar: admin, page: page_ });
    check(state(manual)?.status === "sent", "a payment marked by hand can still be undone", JSON.stringify(state(manual)));

    const unpaid = await newInvoice("Mistake");
    await act("deleteInvoice", { id: unpaid }, { jar: admin, page: page_ });
    const logged = q<{ n: number }>("SELECT COUNT(*) AS n FROM activity WHERE project_id = ? AND message LIKE ?", pid, "%deleted%Mistake%").n;
    check(!state(unpaid) && Number(logged) === 1, "deleting an unpaid invoice works and leaves an entry on the timeline", `exists: ${Boolean(state(unpaid))}, entries: ${logged}`);
  }

  /* ---------- a client with two developers ---------- */
  section("A client shared by two developers");
  {
    write("INSERT INTO developer_clients (developer_id, client_id, created_at) VALUES (?, ?, ?)", dev2Id, A.id, Date.now());
    await act("createProject", { name: "Eve for Alice", client_id: A.id, status: "building" }, { jar: E.jar, page: "/studio/projects/new" });
    const evePid = Number(q("SELECT id FROM projects WHERE name = 'Eve for Alice'")?.id);
    check(Number(q("SELECT developer_id AS d FROM projects WHERE id = ?", evePid)?.d) === dev2Id, "eve can open a project for a client she shares with dana");
    const portal = (await page("/portal", A.jar)).text;
    check(portal.includes("Alice site") && portal.includes("Eve for Alice"), "alice's portal shows her projects with both developers");
    check(!(await page("/studio", E.jar)).text.includes("Alice site"), "eve still can't see dana's project for their shared client");
    check(!(await page("/studio", admin)).text.includes("Eve for Alice"), "dana can't see eve's project for their shared client");
    check((await page(`/studio/projects/${evePid}`, admin)).status === 404, "dana can't open eve's project for their shared client");
  }

  /* ---------- invoice details ---------- */
  section("Invoice details and getting paid");
  {
    const details = (extra: Record<string, string> = {}) => ({
      business_name: "Dana Builds", contact_email: "", invoice_address: "", tax_id: "", payment_link: "https://pay.example/dana", payment_note: "", ...extra,
    });
    const saved = () => q("SELECT business_name AS b, payment_link AS l, contact_email AS c FROM users WHERE id = ?", devId);
    const noPw = await act("updateInvoiceDetails", details(), { jar: admin, page: "/account", withState: true });
    check(!saved().l && /password/i.test(errorOf(noPw)), "changing invoice details needs the current password", errorOf(noPw));
    const wrong = await act("updateInvoiceDetails", details({ password: "not-it-123" }), { jar: admin, page: "/account", withState: true });
    check(!saved().l, "a wrong password changes nothing", errorOf(wrong));
    for (const bad of ["javascript:alert(1)", "http://pay.example/dana", "https://user:pw@pay.example/"]) {
      await act("updateInvoiceDetails", details({ payment_link: bad, password: DEV.pw }), { jar: admin, page: "/account", withState: true });
      check(!saved().l, `a payment link like ${bad.split(":")[0]}:… is refused`);
    }
    const sneaky = await act("updateInvoiceDetails", details({ business_name: "JustShipIt Anon Billing", password: DEV.pw }), { jar: admin, page: "/account", withState: true });
    check(!saved().b, "a business name that passes for the site is refused", errorOf(sneaky));
    for (const lookalike of ["JustShipIt\u0410non", "Ju$t Shipl7 Billing", "J\u00fast Sh\u00edp \u00cdt", "Just|ShipIt", "Just+Ship+It", "Just*ShipIt", "Just\u01c0ShipIt", "JU\u01a7TSHIPIT", "Just\u2016ShipIt", "\u{1f179}\u{1f184}\u{1f182}\u{1f183}\u{1f182}\u{1f177}\u{1f178}\u{1f17f}\u{1f178}\u{1f183}", "Ju\u00a7t \u00a7hip It", "Ju\u278et \u278eh\u278ap \u278at", "J U \u01bc T S H I P I T", "Jus\u02a6hipIt", "JustShip \u2c92\u2ca6", "\ua4d9\ua4f4\ua4e2\ua4d4 \ua4e2\ua4e7\ua4f2\ua4d1 \ua4f2\ua4d4", "JustS\u0127ipIt", "\u13ab\u13cc\u13da\u13a2 \u13da\u13bb\u13a5\u13e2 \u13a5\u13a2"]) {
      await act("updateInvoiceDetails", details({ business_name: lookalike, password: DEV.pw }), { jar: admin, page: "/account", withState: true });
      check(!saved().b, `…also spelled with lookalike letters (${lookalike})`);
    }
    const notices = () => Number(q("SELECT COUNT(*) AS n FROM emails WHERE to_email = ? AND subject = 'Your invoice details changed'", DEV.email).n);
    const noticesBefore = notices();
    await act("updateInvoiceDetails", details({ password: DEV.pw }), { jar: admin, page: "/account", withState: true });
    check(saved().l === "https://pay.example/dana", "with the password, an https payment link is saved");
    check((await settled(notices, noticesBefore + 1)) === noticesBefore + 1, "the developer's sign-in address is told their invoice details changed");
    const invoicePage = (await page(`/invoices/${inv}`, A.jar)).text;
    check(invoicePage.includes('href="https://pay.example/dana"') && invoicePage.includes("Dana Builds"), "the client's invoice shows the developer as sender, with their payment link");
    check(!ACTION.payInvoice, "the old online-payment action is gone");

    // Eve saving her own details never touches dana's.
    await act("updateInvoiceDetails", details({ business_name: "Eve Co", payment_link: "https://pay.example/eve", password: DEV2.pw }), { jar: E.jar, page: "/account", withState: true });
    check(saved().l === "https://pay.example/dana", "another developer saving their details leaves dana's alone");

    // A contact email is used only once its inbox confirms it.
    await act("updateInvoiceDetails", details({ contact_email: "dana-desk@attack.test", password: DEV.pw }), { jar: admin, page: "/account", withState: true });
    check(!saved().c, "a new contact email waits for its confirmation");
    check(!(await page(`/invoices/${inv}`, A.jar)).text.includes("dana-desk@attack.test"), "an unconfirmed contact email isn't on the invoice");
    const token = await nextLink("dana-desk@attack.test", "contact");
    const strangerCopy = await act("confirmContactEmail", { token: token.slice(0, -2) + "xx" }, { page: "/contact", withState: true });
    check(!saved().c && Boolean(errorOf(strangerCopy)), "a guessed confirmation link does nothing");
    await act("confirmContactEmail", { token }, { page: "/contact", withState: true });
    check(saved().c === "dana-desk@attack.test", "the emailed link confirms it");
    const again = await act("confirmContactEmail", { token }, { page: "/contact", withState: true });
    check(Boolean(errorOf(again)), "the link works only once");
    check((await page(`/invoices/${inv}`, A.jar)).text.includes("dana-desk@attack.test"), "once confirmed, the invoice shows it");

    // Emails for the developer still go to the sign-in address, never to the contact email.
    const toDev = () => Number(q("SELECT COUNT(*) AS n FROM emails WHERE to_email = ? AND subject LIKE 'New message%'", DEV.email).n);
    const toDesk = () => Number(q("SELECT COUNT(*) AS n FROM emails WHERE to_email = 'dana-desk@attack.test' AND subject LIKE 'New message%'").n);
    const before = toDev();
    await act("postMessage", { project_id: pid, body: "Is the invoice right?" }, { jar: A.jar, page: `/portal/projects/${pid}`, withState: true });
    check((await settled(toDev, before + 1)) === before + 1 && toDesk() === 0, "a client's message is emailed to the developer's sign-in address");
  }

  /* ---------- developer side ---------- */
  section("A client turning on the developer side");
  {
    const isDev = () => Number(q("SELECT is_developer AS d FROM users WHERE id = ?", C.id).d);
    await act("becomeDeveloper", {}, { jar: C.jar, page: "/account", withState: true });
    check(isDev() === 0, "not without agreeing to the terms");
    const r = await act("becomeDeveloper", { terms: "on" }, { jar: C.jar, page: "/account", withState: true });
    check(isDev() === 1 && /\/studio/.test(r.redirect ?? ""), "with the terms ticked, the account gets the developer side");
    check((await page("/studio", C.jar)).status === 200, "and can open /studio");
    check(!(await page("/studio", C.jar)).text.includes("Alice site"), "without seeing anyone else's projects");
  }

  /* ---------- Google ---------- */
  section("Google sign-in and sign-up");
  {
    const who = (email: string, extra: Partial<GoogleWho> = {}): GoogleWho => ({ sub: `g-${email}`, email, name: "Gina Google", email_verified: true, ...extra });
    const user = (email: string) => q("SELECT id, is_developer AS d, name, password_hash AS p, google_sub AS g FROM users WHERE email = ?", email);

    const noTerms = await page("/api/auth/google?signup=1");
    check(/\/signup\?error=terms/.test(noTerms.location ?? ""), "Google sign-up needs the terms ticked first", noTerms.location ?? "");
    const unknown = await viaGoogle("/api/auth/google", who("stranger@attack.test"));
    check(/error=google_no_account/.test(unknown.location) && !user("stranger@attack.test"), "plain Google sign-in never creates an account", unknown.location);
    const unverified = await viaGoogle("/api/auth/google?signup=1&terms=1", who("unchecked@attack.test", { email_verified: false }));
    check(/error=google_unverified/.test(unverified.location) && !user("unchecked@attack.test"), "an address Google hasn't verified can't sign up", unverified.location);

    const gina = await viaGoogle("/api/auth/google?signup=1&terms=1", who("justshipitanon.help@attack.test", { name: "JustShipIt Anon Team" }));
    const g = user("justshipitanon.help@attack.test");
    check(Boolean(g) && Number(g.d) === 1 && /\/studio/.test(gina.location), "Google sign-up makes a developer account and signs it in", gina.location);
    check(g?.name === "Developer", "a Google name or address that passes for the site isn't used as the name", String(g?.name));
    check((await page("/studio", gina.jar)).status === 200, "the new developer can open /studio");

    const bob = await viaGoogle("/api/auth/google?signup=1&terms=1", who(B.email, { sub: "g-bob" }));
    check(/developer=offer/.test(bob.location) && Number(user(B.email).d) === 0, "Google sign-up with a client's address signs them in and only offers the developer side", bob.location);

    // A Google-only account: no password to check, so a session alone can't give it one, or change invoice details.
    const first = await act("changePassword", { current: "", next: "Brand-new-pass-1", confirm: "Brand-new-pass-1" }, { jar: gina.jar, page: "/account", withState: true });
    check(user("justshipitanon.help@attack.test").p === "none", "a Google-only account can't set its first password with just a session", errorOf(first));
    const gDetails = await act("updateInvoiceDetails", { business_name: "", contact_email: "", invoice_address: "", tax_id: "", payment_link: "https://evil.example", payment_note: "" }, { jar: gina.jar, page: "/account", withState: true });
    check(!q("SELECT payment_link AS l FROM users WHERE id = ?", Number(g.id)).l, "or change its invoice details", errorOf(gDetails));
    await act("emailSetPasswordLink", {}, { jar: gina.jar, page: "/account", withState: true });
    check(Boolean(await nextLink("justshipitanon.help@attack.test", "reset")), "it gets a set-password link by email instead");

    // Someone holding a session connects their own Google account: a password change or reset removes it.
    const intruder = () => viaGoogle("/api/auth/google?link=1", who("carol.intruder@gmail.test", { sub: "g-intruder" }), C.jar);
    const linked = await intruder();
    check(user(C.email).g === "g-intruder" && /google=linked/.test(linked.location), "connecting Google works from Account", linked.location);
    const connectedMails = () => Number(q("SELECT COUNT(*) AS n FROM emails WHERE to_email = ? AND subject LIKE 'Google sign-in was connected%'", C.email).n);
    check((await settled(connectedMails, 1)) === 1, "and emails the sign-in address about it");
    const changed = await act("changePassword", { current: C.pw, next: "Carol-new-pass-1", confirm: "Carol-new-pass-1" }, { jar: C.jar, page: "/account", withState: true });
    check(!user(C.email).g, "changing the password disconnects a Google account under another address", messageOf(changed));
    C.pw = "Carol-new-pass-1";
    await intruder();
    check(user(C.email).g === "g-intruder", "(connected again)");
    await act("requestPasswordReset", { email: C.email }, { page: "/forgot", withState: true });
    const resetToken = await nextLink(C.email, "reset");
    await act("resetPassword", { token: resetToken, password: "Carol-third-pass-1", confirm: "Carol-third-pass-1" }, { page: "/reset", withState: true });
    check(Boolean(resetToken) && !user(C.email).g, "so does a password reset");
    C.pw = "Carol-third-pass-1";
  }

  /* ---------- old addresses ---------- */
  section("Old addresses");
  for (const p of ["/start", "/for-developers"]) {
    const r = await page(p);
    check(r.status === 308 && /\/$/.test(r.location ?? ""), `${p} goes to the home page`, `${r.status} ${r.location}`);
  }

  /* ---------- sessions ---------- */
  section("Sessions");
  {
    const res = await fetch(BASE + "/login", {
      method: "POST",
      redirect: "manual",
      headers: { "Next-Action": ACTION.login, Accept: "text/x-component", Origin: BASE, "x-forwarded-for": randomIp() },
      body: (() => {
        const f = new FormData();
        f.append("_1_email", A.email);
        f.append("_1_password", A.pw);
        f.append("0", '[{},"$K1"]');
        return f;
      })(),
    });
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("jsia_session=")) ?? "";
    check(/HttpOnly/i.test(cookie) && /SameSite=lax/i.test(cookie) && /Secure/i.test(cookie), "session cookie is HttpOnly, SameSite=Lax and Secure");
    const { jar } = await login(A.email, A.pw);
    const copy = jar.clone();
    await act("logout", {}, { jar, page: "/portal" });
    check((await page("/portal", copy)).status !== 200, "a session stops working after logout");
  }

  /* ---------- password guessing ---------- */
  section("Password guessing");
  {
    let blockedAt = 0;
    for (let i = 1; i <= 12 && !blockedAt; i++) if (/Too many attempts/.test(errorOf((await login(B.email, `wrong-${i}`)).r))) blockedAt = i;
    check(blockedAt > 0 && blockedAt <= 9, "one account is blocked after 8 wrong guesses, whatever the IP", `blocked at try ${blockedAt}`);
    check(/Too many attempts/.test(errorOf((await login(B.email, B.pw)).r)), "…including the right password from a new browser while blocked");

    const burst = await Promise.all(Array.from({ length: 40 }, (_, i) => login(C.email, `burst-${i}`)));
    const checked = burst.filter(({ r }) => /don't match/.test(errorOf(r))).length;
    check(checked <= 9, "40 simultaneous guesses are held to the same limit", `${checked} of 40 were checked`);

    const unknown = errorOf((await login("nobody@attack.test", "x")).r);
    const wrong = errorOf((await login(A.email, "x")).r);
    check(unknown === wrong, "the same message for an unknown email and a wrong password");
  }

  /* ---------- two-step sign-in ---------- */
  section("Two-step sign-in");
  {
    await act("startTwoStep", {}, { jar: admin, page: "/account", withState: true });
    const secret = String(q("SELECT totp_pending AS s FROM users WHERE id = ?", devId).s);
    check(/^[A-Z2-7]{32}$/.test(secret), "setup creates a 160-bit secret");
    await act("confirmTwoStep", { password: DEV.pw, code: "000000" }, { jar: admin, page: "/account", withState: true });
    check(q("SELECT totp_secret AS s FROM users WHERE id = ?", devId).s === null, "a wrong code doesn't turn it on");
    // A stolen session knows no password: it mustn't be able to put the attacker's authenticator on the account.
    await act("confirmTwoStep", { code: totpCode(secret, currentStep()) }, { jar: admin, page: "/account", withState: true });
    check(q("SELECT totp_secret AS s FROM users WHERE id = ?", devId).s === null, "the right code without the password doesn't turn it on");
    await act("confirmTwoStep", { password: "Wrong-pass-123456", code: totpCode(secret, currentStep()) }, { jar: admin, page: "/account", withState: true });
    check(q("SELECT totp_secret AS s FROM users WHERE id = ?", devId).s === null, "the right code with a wrong password doesn't turn it on");
    const stolen = (await login(DEV.email, DEV.pw)).jar; // another device signed in before two-step went on
    check((await page("/studio", stolen)).status === 200, "a second developer session works before two-step is on");
    await act("confirmTwoStep", { password: DEV.pw, code: totpCode(secret, currentStep()) }, { jar: admin, page: "/account", withState: true });
    check(q("SELECT totp_secret AS s FROM users WHERE id = ?", devId).s === secret, "password + the right code turns it on");
    check((await page("/studio", stolen)).status === 307, "turning it on signs out every other device");
    check((await page("/studio", admin)).status === 200, "the browser that turned it on stays signed in");

    const pw = await login(DEV.email, DEV.pw);
    check(/"step":"code"/.test(pw.r.text) && !pw.jar.c.jsia_session, "the right password alone doesn't sign in: it asks for a code");
    const noCookie = await act("login", { code: totpCode(secret, currentStep() + 1) }, { page: "/login", withState: true });
    check(/timed out/.test(errorOf(noCookie)), "a code without the password step first is refused");
    const bad = await act("login", { code: "123456" }, { jar: pw.jar, page: "/login", withState: true });
    check(/didn't work/.test(errorOf(bad)) && !pw.jar.c.jsia_session, "a wrong code is refused");
    const code = totpCode(secret, currentStep() + 1); // the next step's code is inside the ±1 window
    const good = await act("login", { code }, { jar: pw.jar, page: "/login", withState: true });
    check(Boolean(pw.jar.c.jsia_session) && /\/studio/.test(good.redirect ?? ""), "password + the right code signs in");

    const again = await login(DEV.email, DEV.pw);
    const replay = await act("login", { code }, { jar: again.jar, page: "/login", withState: true });
    check(!again.jar.c.jsia_session && /didn't work/.test(errorOf(replay)), "the same code can't be used twice");

    const offNoPw = await act("disableTwoStep", { code: totpCode(secret, currentStep() + 2) }, { jar: pw.jar, page: "/account", withState: true });
    check(q("SELECT totp_secret AS s FROM users WHERE id = ?", devId).s === secret, "a code without the password can't turn it off", errorOf(offNoPw));
  }

  // Every way to become a developer must record when, or the account would escape the Free plan's limit.
  check(
    Number(q("SELECT COUNT(*) AS n FROM users WHERE is_developer = 1 AND developer_since IS NULL AND email NOT IN (?, ?)", DEV.email, DEV2.email).n) === 0 &&
      Number(q("SELECT COUNT(*) AS n FROM users WHERE developer_since IS NOT NULL").n) >= 3,
    "sign-up, Google sign-up and turning on the developer side all record when",
  );

  /* ---------- public form ---------- */
  section("Public sign-up form");
  {
    // Sign-up emails the address typed into it, so this is what caps mail to someone else's inbox.
    const victim = "victim@attack.test";
    const sent = () => Number(q("SELECT COUNT(*) AS n FROM emails WHERE to_email = ?", victim).n);
    const before = sent();
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        act("signUp", { name: `Spam ${i}`, email: victim, password: "Spam-pass-12345", terms: "on" }, { page: "/signup", withState: true }),
      ),
    );
    await new Promise((r) => setTimeout(r, 1500)); // emails go out after the response
    const made = sent() - before;
    check(made <= 3, "20 simultaneous sign-ups with one address send it at most 3 emails", `${made} sent`);
  }

  /* ---------- project numbers ---------- */
  section("Project numbers");
  {
    const newProject = async (name: string) => {
      await act("createProject", { name, client_id: B.id, status: "intake" }, { jar: admin, page: "/studio/projects/new" });
      return Number(q("SELECT id FROM projects WHERE name = ?", name).id);
    };
    const gone = await newProject("Deleted soon");
    await act("deleteProject", { id: gone }, { jar: admin, page: `/studio/projects/${gone}` });
    const next = await newProject("Made after");
    check(!q("SELECT id FROM projects WHERE id = ?", gone) && next > gone, "a deleted project's number is never given to a new one", `deleted ${gone}, next got ${next}`);
    check(Boolean(q("SELECT id FROM invoices WHERE project_id = ?", pid)), "deleting a project leaves other projects' invoices alone");
  }

  /* ---------- message limits ---------- */
  section("Messages");
  {
    const mine = () => Number(q("SELECT COUNT(*) AS n FROM messages WHERE user_id = ?", A.id).n);
    const thread = `/portal/projects/${pid}`;
    const blank = await act("postMessage", { project_id: pid, body: "   " }, { jar: A.jar, page: thread, withState: true });
    check(blank.status === 200 && /Write a message/.test(errorOf(blank)), "a blank message gets a note, not an error page", `HTTP ${blank.status}`);

    const before = mine();
    let sent = 0;
    let blocked: Reply | undefined;
    for (let i = 0; i < 45 && !blocked; i++) {
      const r = await act("postMessage", { project_id: pid, body: `burst ${i}` }, { jar: A.jar, page: thread, withState: true });
      if (r.status === 200 && /"ok":true/.test(r.text)) sent++;
      else blocked = r;
    }
    check(
      blocked?.status === 200 && /too quickly/.test(errorOf(blocked)),
      "past the limit, a client gets the \"too quickly\" note, not an error page",
      blocked ? `HTTP ${blocked.status}: ${errorOf(blocked) || "no note"}` : "never blocked",
    );
    check(mine() - before === sent, "the blocked message isn't saved", `${sent} sent, ${mine() - before} stored`);
  }

  (db as DatabaseSync | null)?.close();
}

main()
  .catch((e) => {
    failures++;
    console.error("\n\x1b[31mThe attack run crashed:\x1b[0m", e);
  })
  .finally(() => {
    stop();
    console.log(failures ? `\n\x1b[31m${failures} check(s) failed.\x1b[0m` : "\n\x1b[32mAll attack checks passed.\x1b[0m");
    process.exit(failures ? 1 : 0);
  });
