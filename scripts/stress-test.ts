/**
 * Stress test: load against a real production build of this app.
 *
 *   npm run stress           # builds, then runs this
 *
 * Like security-attack.ts, it starts `next start` on a spare port with a throwaway SQLite database in
 * the OS temp folder: your data/ folder, Turso and the live site are never touched. It seeds an admin
 * and 30 clients with a project each, then measures throughput and latency of pages and actions at
 * rising concurrency, floods the login, message and brief forms, sends oversized bodies, and runs a
 * mixed soak while watching the server's memory. It exits non-zero if a check fails.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.STRESS_PORT ?? 3198);
const BASE = `http://localhost:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "jsia-stress-"));
const DB_PATH = path.join(TMP, "stress.db");
const ADMIN = { email: "admin@stress.test", seeded: "Seeded-admin-pass-1", pw: "Chosen-admin-pass-2" };
const CLIENTS = 30;
const SECONDS = Number(process.env.STRESS_SECONDS ?? 8); // per load step

/* ------------------------------------------------------------ tiny browser (as in security-attack.ts) */

const manifestFile = path.join(ROOT, ".next/server/server-reference-manifest.json");
if (!fs.existsSync(manifestFile)) throw new Error("No production build found. Run `npm run stress`, which builds first.");
const ACTION: Record<string, string> = Object.fromEntries(
  Object.entries(JSON.parse(fs.readFileSync(manifestFile, "utf8")).node as Record<string, { exportedName: string }>).map(([id, v]) => [v.exportedName, id]),
);

class Jar {
  c: Record<string, string> = {};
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
      else this.c[k] = v;
    }
  }
}

type Reply = { status: number; text: string; redirect: string | null };
const randomIp = () => `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}`;

async function act(name: string, fields: Record<string, string | number>, o: { jar?: Jar; page?: string; withState?: boolean; ip?: string } = {}): Promise<Reply> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(`_1_${k}`, String(v));
  fd.append("0", JSON.stringify(o.withState ? [{}, "$K1"] : ["$K1"]));
  const res = await fetch(BASE + (o.page ?? "/"), {
    method: "POST",
    redirect: "manual",
    headers: {
      "Next-Action": ACTION[name],
      Accept: "text/x-component",
      Origin: BASE,
      "x-forwarded-for": o.ip ?? randomIp(),
      ...(o.jar ? { Cookie: o.jar.header() } : {}),
    },
    body: fd,
  });
  o.jar?.take(res);
  return { status: res.status, text: await res.text(), redirect: res.headers.get("x-action-redirect") };
}

async function page(p: string, jar?: Jar) {
  const res = await fetch(BASE + p, { redirect: "manual", headers: { "x-forwarded-for": randomIp(), ...(jar ? { Cookie: jar.header() } : {}) } });
  const text = await res.text();
  return { status: res.status, bytes: text.length };
}

const login = (email: string, password: string, jar = new Jar()) => act("login", { email, password }, { jar, page: "/login", withState: true }).then((r) => ({ jar, r }));
const errorOf = (r: Reply) => r.text.match(/"error":"([^"]+)"/)?.[1] ?? "";

/* ------------------------------------------------------------ load runner */

type Sample = { ms: number; status: number };
type Result = { name: string; conc: number; n: number; rps: number; p50: number; p95: number; p99: number; max: number; codes: Record<string, number>; errors: number };
const results: Result[] = [];

const pct = (s: number[], p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0);
function summarize(name: string, conc: number, samples: Sample[], wallMs: number): Result {
  const ms = samples.map((s) => s.ms).sort((a, b) => a - b);
  const codes: Record<string, number> = {};
  for (const s of samples) codes[s.status || "net-err"] = (codes[s.status || "net-err"] ?? 0) + 1;
  const errors = samples.filter((s) => s.status === 0 || s.status >= 500).length;
  return { name, conc, n: samples.length, rps: samples.length / (wallMs / 1000), p50: pct(ms, 50), p95: pct(ms, 95), p99: pct(ms, 99), max: ms.at(-1) ?? 0, codes, errors };
}

/** Runs `fn` from `conc` workers for `seconds` (or until `total` calls). */
async function load(name: string, conc: number, fn: (i: number) => Promise<number>, o: { seconds?: number; total?: number; quiet?: boolean } = {}) {
  const samples: Sample[] = [];
  const end = Date.now() + (o.seconds ?? SECONDS) * 1000;
  let next = 0;
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: conc }, async () => {
      while (o.total !== undefined ? next < o.total : Date.now() < end) {
        const i = next++;
        const s = performance.now();
        let status = 0;
        try {
          status = await fn(i);
        } catch {
          status = 0;
        }
        samples.push({ ms: performance.now() - s, status });
      }
    }),
  );
  const r = summarize(name, conc, samples, performance.now() - t0);
  if (!o.quiet) {
    results.push(r);
    const codes = Object.entries(r.codes).map(([k, v]) => `${k}×${v}`).join(" ");
    console.log(
      `  ${name.padEnd(34)} c=${String(conc).padStart(3)}  ${r.rps.toFixed(0).padStart(5)} req/s  p50 ${r.p50.toFixed(0).padStart(5)}ms  p95 ${r.p95.toFixed(0).padStart(5)}ms  p99 ${r.p99.toFixed(0).padStart(5)}ms  max ${r.max.toFixed(0).padStart(5)}ms  [${codes}]`,
    );
  }
  return r;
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
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.seeded,
    TRUSTED_PROXY_HOPS: "1",
    TURSO_DATABASE_URL: "",
    TURSO_AUTH_TOKEN: "",
    RESEND_API_KEY: "",
    BREVO_API_KEY: "",
    BREVO_SENDER: "",
    GMAIL_ADDRESS: "",
    GMAIL_APP_PASSWORD: "",
    DODO_PAYMENTS_API_KEY: "",
    GOOGLE_CLIENT_ID: "",
    ADMIN_DISABLE_2FA: "",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));
const stop = () => {
  server.kill();
  fs.rmSync(TMP, { recursive: true, force: true });
};

/** Resident memory of the server and every process under it, in MB. */
function serverRssMb(): number {
  const rows = execFileSync("ps", ["-eo", "pid=,ppid=,rss="]).toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  const tree = new Set([server.pid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of rows) {
      if (tree.has(ppid) && !tree.has(pid)) {
        tree.add(pid);
        grew = true;
      }
    }
  }
  return rows.filter(([pid]) => tree.has(pid)).reduce((s, [, , rss]) => s + rss, 0) / 1024;
}

async function main() {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(BASE + "/login")).ok) break;
    } catch {}
    if (i > 60) throw new Error(`Server didn't start:\n${serverLog}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  let db: DatabaseSync | null = null;
  const q = <T = Record<string, number | string | null>>(sql: string, ...p: (string | number)[]) => (db ??= new DatabaseSync(DB_PATH, { readOnly: true, timeout: 5000 })).prepare(sql).get(...p) as T;
  const count = (table: string) => Number(q(`SELECT COUNT(*) AS n FROM ${table}`).n);

  /* ---------- seed ---------- */
  section(`Seeding: admin + ${CLIENTS} clients, one project and invoice each`);
  const first = await login(ADMIN.email, ADMIN.seeded);
  await act("changePassword", { current: ADMIN.seeded, next: ADMIN.pw, confirm: ADMIN.pw }, { jar: first.jar, page: "/account", withState: true });
  const admin = first.jar;
  const clients: { jar: Jar; email: string; pw: string; id: number; pid: number; inv: number }[] = [];
  for (let i = 0; i < CLIENTS; i++) {
    const email = `client${i}@stress.test`;
    const r = await act("createClient", { name: `Client ${i}`, email, company: `Co ${i}` }, { jar: admin, page: "/admin/clients", withState: true });
    const temp = r.text.match(/"secret":"([^"]+)"/)?.[1] ?? "";
    const { jar } = await login(email, temp);
    const pw = `Client-pass-${i}-123456`;
    await act("changePassword", { current: temp, next: pw, confirm: pw }, { jar, page: "/account", withState: true });
    const id = Number(q("SELECT id FROM users WHERE email = ?", email).id);
    await act("createProject", { name: `Project ${i}`, client_id: id, status: "building", milestones: "Design\nBuild\nLaunch" }, { jar: admin, page: "/admin/projects/new" });
    const pid = Number(q("SELECT id FROM projects WHERE client_id = ?", id).id);
    await act("createInvoice", { project_id: pid, title: "Deposit", amount: "500", send: "on" }, { jar: admin, page: `/admin/projects/${pid}` });
    const inv = Number(q("SELECT id FROM invoices WHERE project_id = ?", pid).id);
    await act("shipDeliverable", { project_id: pid, title: "Homepage", url: "https://example.com", notes: "v1" }, { jar: admin, page: `/admin/projects/${pid}` });
    clients.push({ jar, email, pw, id, pid, inv });
  }
  check(count("users") === CLIENTS + 1 && count("projects") === CLIENTS && count("invoices") === CLIENTS, "seed data created", `${count("users")} users, ${count("projects")} projects`);
  check((await page("/portal", clients[0].jar)).status === 200 && (await page("/admin", admin)).status === 200, "sessions work");
  const rssStart = serverRssMb();
  console.log(`  server memory after seeding: ${rssStart.toFixed(0)} MB`);

  /* ---------- read throughput ---------- */
  section(`Page throughput (${SECONDS}s per step)`);
  const pick = (i: number) => clients[i % clients.length];
  for (const c of [10, 50, 200]) await load("GET / (home)", c, () => page("/").then((r) => r.status));
  await load("GET /login", 50, () => page("/login").then((r) => r.status));
  await load("GET /start (brief form)", 50, () => page("/start").then((r) => r.status));
  for (const c of [10, 50, 100]) await load("GET /portal (signed-in client)", c, (i) => page("/portal", pick(i).jar).then((r) => r.status));
  await load("GET /portal/projects/:id", 50, (i) => page(`/portal/projects/${pick(i).pid}`, pick(i).jar).then((r) => r.status));
  await load("GET /invoices/:id", 50, (i) => page(`/invoices/${pick(i).inv}`, pick(i).jar).then((r) => r.status));
  for (const c of [10, 50]) await load("GET /admin (dashboard)", c, () => page("/admin", admin).then((r) => r.status));
  await load("GET /admin (stranger → 404)", 50, () => page("/admin").then((r) => r.status));
  const reads = results.filter((r) => r.name.startsWith("GET"));
  check(reads.every((r) => r.errors === 0), "no 5xx or dropped connections on any page", `${reads.reduce((s, r) => s + r.n, 0)} requests`);

  /* ---------- login flood ---------- */
  section("Login flood: 300 correct sign-ins at once (30 accounts × 10, random IPs)");
  {
    const probe: number[] = [];
    let flooding = true;
    const prober = (async () => {
      while (flooding) {
        const s = performance.now();
        await page("/");
        probe.push(performance.now() - s);
        await new Promise((r) => setTimeout(r, 10));
      }
    })();
    const outcomes: Record<string, number> = {};
    const r = await load("login (correct password)", 300, async (i) => {
      const c = pick(i);
      const { r } = await login(c.email, c.pw);
      const k = r.redirect ? "signed in" : errorOf(r) || `status ${r.status}`;
      outcomes[k] = (outcomes[k] ?? 0) + 1;
      return r.status;
    }, { total: 300 });
    flooding = false;
    await prober;
    probe.sort((a, b) => a - b);
    console.log(`  outcomes: ${Object.entries(outcomes).map(([k, v]) => `${v} × "${k}"`).join(", ")}`);
    console.log(`  home page while flooding: p50 ${pct(probe, 50).toFixed(0)}ms, p95 ${pct(probe, 95).toFixed(0)}ms, max ${(probe.at(-1) ?? 0).toFixed(0)}ms (${probe.length} probes)`);
    check(r.errors === 0, "no 5xx during the flood");
    check((outcomes["signed in"] ?? 0) > 0, "some sign-ins succeed during the flood", `${outcomes["signed in"] ?? 0} of 300`);
    check(pct(probe, 95) < 1000, "pages stay responsive while passwords are checked", `p95 ${pct(probe, 95).toFixed(0)}ms`);
    // Sustained: as many sign-ins as the server can take, one after another per worker.
    await load("login, sustained", 8, async (i) => (await login(pick(i).email, pick(i).pw)).r.status);
  }

  /* ---------- write storm ---------- */
  section(`Message storm: ${CLIENTS} clients × 50 messages, all at once (limit is 40 per 10 min)`);
  {
    const before = count("messages");
    let accepted = 0;
    let slowedDown = 0;
    const r = await load("postMessage", 100, async (i) => {
      const c = clients[i % CLIENTS];
      const res = await act("postMessage", { project_id: c.pid, body: `storm ${i}` }, { jar: c.jar, page: `/portal/projects/${c.pid}`, withState: true });
      if (res.status === 200 && /"ok":true/.test(res.text)) accepted++;
      else if (res.status === 200 && /too quickly/.test(errorOf(res))) slowedDown++;
      return res.status;
    }, { total: CLIENTS * 50 });
    const stored = count("messages") - before;
    check(stored === accepted, "every accepted message is stored, none lost or doubled", `${accepted} accepted, ${stored} stored`);
    check(stored === CLIENTS * 40, "the per-user limit holds exactly under concurrency", `${stored} of ${CLIENTS * 50} (expected ${CLIENTS * 40})`);
    const perUser = q<{ mx: number; mn: number }>("SELECT MAX(n) mx, MIN(n) mn FROM (SELECT COUNT(*) n FROM messages GROUP BY user_id)");
    check(perUser.mx === 40 && perUser.mn === 40, "each client got exactly 40", `min ${perUser.mn}, max ${perUser.mx}`);
    check(slowedDown === CLIENTS * 10 && !r.codes["500"], "every rejected post gets the \"too quickly\" note, not a server error", `${slowedDown} notes, ${r.codes["500"] ?? 0} HTTP 500`);
  }

  /* ---------- brief flood ---------- */
  section("Public brief form: 400 briefs from 400 different IPs and emails");
  {
    const before = count("leads");
    let ok = 0;
    const r = await load("submitBrief", 50, async (i) => {
      const res = await act("submitBrief", { name: `Lead ${i}`, email: `lead${i}@stress.test`, details: "We need a website for our bakery with online ordering please." }, { page: "/start", withState: true });
      if (res.status === 200 && /"ok":true/.test(res.text)) ok++;
      return res.status;
    }, { total: 400 });
    const made = count("leads") - before;
    check(r.errors === 0, "no 5xx");
    check(made === ok, "every accepted brief is stored once", `${ok} accepted, ${made} stored`);
    const outbox = count("emails");
    console.log(`  emails table rows now: ${outbox} (emails are queued there since Resend is off)`);
  }

  /* ---------- oversized bodies ---------- */
  section("Oversized and malformed requests");
  {
    const big = "x".repeat(2 * 1024 * 1024);
    const c = clients[0];
    const before = count("messages");
    const m = await act("postMessage", { project_id: c.pid, body: big }, { jar: c.jar, page: "/portal", withState: true });
    check(count("messages") === before, "a 2 MB message is refused", `HTTP ${m.status}`);
    await act("submitBrief", { name: "Big", email: "big@stress.test", details: "y".repeat(6000) }, { page: "/start", withState: true });
    const bigLead = q<{ len: number } | undefined>("SELECT LENGTH(details) AS len FROM leads WHERE email = 'big@stress.test'");
    check(!bigLead || bigLead.len <= 5000, "a 6,000-character brief never stores more than 5,000", bigLead ? `stored, cut to ${bigLead.len}` : "refused");
    const huge = await fetch(BASE + "/start", { method: "POST", headers: { "Next-Action": ACTION.submitBrief, Origin: BASE }, body: "z".repeat(20 * 1024 * 1024) }).then((r) => r.status).catch(() => 0);
    check(huge !== 200, "a 20 MB raw body is refused", `HTTP ${huge || "connection closed"}`);
    const junk = await fetch(BASE + "/login", { method: "POST", headers: { "Next-Action": "deadbeef".repeat(5), Origin: BASE }, body: "{{{" }).then((r) => r.status).catch(() => 0);
    check(junk !== 0 && junk < 500, "an unknown action id is turned away without a server error", `HTTP ${junk}`);
    check((await page("/")).status === 200, "the server is still up afterwards");
  }

  /* ---------- soak ---------- */
  const soakSeconds = Number(process.env.STRESS_SOAK ?? 45);
  section(`Mixed soak: ${soakSeconds}s at 50 concurrent users (pages, portal, admin, briefs)`);
  {
    const mix = async (i: number) => {
      const roll = i % 20;
      if (roll < 8) return (await page("/")).status;
      if (roll < 14) return (await page("/portal", pick(i).jar)).status;
      if (roll < 17) return (await page(`/portal/projects/${pick(i).pid}`, pick(i).jar)).status;
      if (roll < 19) return (await page("/admin", admin)).status;
      return (await act("submitBrief", { name: `Soak ${i}`, email: `soak${i}@stress.test`, details: "A long enough description of the project we would like." }, { page: "/start", withState: true })).status;
    };
    const mem: number[] = [];
    let soaking = true;
    const sampler = (async () => {
      while (soaking) {
        mem.push(serverRssMb());
        await new Promise((r) => setTimeout(r, 2000));
      }
    })();
    const r = await load("mixed", 50, mix, { seconds: soakSeconds });
    soaking = false;
    await sampler;
    const rssEnd = serverRssMb();
    console.log(`  server memory: ${rssStart.toFixed(0)} MB after seeding → peak ${Math.max(...mem).toFixed(0)} MB during soak → ${rssEnd.toFixed(0)} MB after`);
    check(r.errors === 0, "no 5xx during the soak", `${r.n} requests`);
    const firstHalf = mem.slice(0, mem.length >> 1), secondHalf = mem.slice(mem.length >> 1);
    const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
    console.log(`  memory, first half of soak avg ${avg(firstHalf).toFixed(0)} MB, second half avg ${avg(secondHalf).toFixed(0)} MB`);
  }

  const dbMb = (fs.statSync(DB_PATH).size + (fs.existsSync(DB_PATH + "-wal") ? fs.statSync(DB_PATH + "-wal").size : 0)) / 1024 / 1024;
  console.log(`\n  database at the end: ${dbMb.toFixed(1)} MB, ${count("messages")} messages, ${count("leads")} leads, ${count("rate_limits")} rate-limit rows`);
  const crashes = serverLog.match(/(Error|⨯)[^\n]*/g)?.filter((l) => !/too quickly/.test(l)) ?? [];
  console.log(`  unexpected server log errors: ${crashes.length}${crashes.length ? "\n    " + [...new Set(crashes)].slice(0, 8).join("\n    ") : ""}`);

  fs.writeFileSync(path.join(os.tmpdir(), "jsia-stress-results.json"), JSON.stringify(results, null, 2));
  (db as DatabaseSync | null)?.close();
}

main()
  .catch((e) => {
    failures++;
    console.error("\n\x1b[31mThe stress run crashed:\x1b[0m", e, "\n--- server log ---\n", serverLog.slice(-3000));
  })
  .finally(() => {
    stop();
    console.log(failures ? `\n\x1b[31m${failures} check(s) failed.\x1b[0m` : "\n\x1b[32mAll stress checks passed.\x1b[0m");
    process.exit(failures ? 1 : 0);
  });
