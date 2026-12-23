/**
 * Developer profiles, project requests and client sign-up, end to end: starts the production build with a
 * throwaway database and a stand-in for Google, then plays developers and clients.
 *
 *   npm run requests:check
 *
 * Never touches data/, Turso, Dodo or Google. Exits non-zero if anything fails.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../src/lib/password";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.REQUESTS_PORT ?? 3193);
const BASE = `http://localhost:${PORT}`;
const GOOGLE = `http://localhost:${PORT + 1}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "jsia-requests-"));
const DB_PATH = path.join(TMP, "requests.db");
const PW = "Requests-pass-123";
const DAY = 86_400_000;

/* ---------- stand-in Google (as in security-attack.ts) ---------- */
type GoogleWho = { sub: string; email: string; name: string; email_verified: boolean };
let googleNext: GoogleWho = { sub: "g-0", email: "nobody@requests.test", name: "Nobody", email_verified: true };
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
    const claims = JSON.parse(Buffer.from(new URLSearchParams(body).get("code") ?? "", "base64url").toString() || "{}");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id_token: [b64({ alg: "none" }), b64({ ...claims, iss: "https://accounts.google.com", aud: "requests-client", exp: Math.floor(Date.now() / 1000) + 300 }), "x"].join(".") }));
  })
  .listen(PORT + 1);

/* ---------- tiny browser ---------- */
const manifest = path.join(ROOT, ".next/server/server-reference-manifest.json");
if (!fs.existsSync(manifest)) throw new Error("No production build found. Run `npm run requests:check`, which builds first.");
const ACTION: Record<string, string> = Object.fromEntries(
  Object.entries(JSON.parse(fs.readFileSync(manifest, "utf8")).node as Record<string, { exportedName: string }>).map(([id, v]) => [v.exportedName, id]),
);
class Jar {
  c: Record<string, string> = {};
  constructor(session?: string) {
    if (session) this.c.jsia_session = session;
  }
  header = () => Object.entries(this.c).map(([k, v]) => `${k}=${v}`).join("; ");
  take(res: Response) {
    for (const sc of res.headers.getSetCookie()) {
      const [kv, ...attrs] = sc.split(";");
      const i = kv.indexOf("=");
      const exp = attrs.find((a) => /^\s*expires=/i.test(a))?.split("=")[1];
      const v = kv.slice(i + 1).trim();
      if (!v || (exp && new Date(exp).getTime() < Date.now())) delete this.c[kv.slice(0, i).trim()];
      else this.c[kv.slice(0, i).trim()] = v;
    }
  }
}
const randomIp = () => `10.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}.${(Math.random() * 255) | 0}`;
type Reply = { status: number; text: string; redirect: string; error: string; message: string };
/** The page each form is on. Next forwards an action posted elsewhere, and drops any cookie it sets. */
const FORM_PAGE: Record<string, string> = {
  saveBrief: "/d/asha/request", sendDraft: "/request", saveProfile: "/studio/profile", withdrawRequest: "/portal", discardDraft: "/request", reportPage: "/login", reportRequest: "/studio/requests", login: "/login", signUp: "/signup", confirmEmail: "/verify",
};
/** Calls a (prevState, formData) server action as the browser does; `plain` for (formData) actions. */
async function act(name: string, fields: Record<string, string | number>, jar = new Jar(), o: { ip?: string; plain?: boolean } = {}): Promise<Reply> {
  if (!ACTION[name]) return { status: 0, text: "", redirect: "", error: `no action called ${name}`, message: "" };
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(`_1_${k}`, String(v));
  fd.append("0", JSON.stringify(o.plain ? ["$K1"] : [{}, "$K1"]));
  const res = await fetch(BASE + (FORM_PAGE[name] ?? "/login"), {
    method: "POST", redirect: "manual", body: fd,
    headers: { "Next-Action": ACTION[name], Accept: "text/x-component", Origin: BASE, Cookie: jar.header(), "x-forwarded-for": o.ip ?? randomIp() },
  });
  jar.take(res);
  const text = await res.text();
  const str = (key: string) => {
    const m = text.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`));
    return m && m[1] !== "$undefined" ? (JSON.parse(`"${m[1]}"`) as string) : "";
  };
  const redirect = (res.headers.get("x-action-redirect") ?? "").split(";")[0];
  // After a redirect the reply is the next page, whose own data may mention "error".
  return { status: res.status, text, redirect, error: redirect ? "" : str("error"), message: redirect ? "" : str("message") };
}
async function page(p: string, jar = new Jar()) {
  const res = await fetch(BASE + p, { redirect: "manual", headers: { Cookie: jar.header() } });
  jar.take(res);
  const text = await res.text();
  // What a person sees: no scripts, styles or tags.
  const seen = text.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  return { status: res.status, location: (res.headers.get("location") ?? "").replace(BASE, ""), text, seen };
}

async function viaGoogle(start: string, who: Partial<GoogleWho> & { email: string }, jar = new Jar()) {
  googleNext = { sub: `g-${who.email}`, name: "Googled Person", email_verified: true, ...who };
  const first = await page(start, jar);
  if (!first.location.startsWith(GOOGLE)) return { jar, location: first.location };
  const back = (await fetch(first.location, { redirect: "manual" })).headers.get("location") ?? "";
  return { jar, location: (await page(back.replace(BASE, ""), jar)).location };
}

/* ---------- reporting ---------- */
let failures = 0;
const section = (t: string) => console.log(`\n\x1b[1m${t}\x1b[0m`);
function check(ok: boolean, name: string, detail: unknown = "") {
  if (!ok) failures++;
  console.log(`  ${ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗"} ${name}${!ok && detail !== "" ? ` (${String(detail).slice(0, 300)})` : ""}\x1b[0m`);
}

/* ---------- server ---------- */
const ENV = {
  ...process.env, NODE_ENV: "production", APP_URL: BASE, DATABASE_PATH: DB_PATH, TRUSTED_PROXY_HOPS: "1", TURSO_DATABASE_URL: "", TURSO_AUTH_TOKEN: "",
  RESEND_API_KEY: "", BREVO_API_KEY: "", BREVO_SENDER: "", GMAIL_ADDRESS: "", GMAIL_APP_PASSWORD: "", OPERATOR_EMAIL: "operator@requests.test",
  GOOGLE_CLIENT_ID: "requests-client", GOOGLE_CLIENT_SECRET: "requests-secret", GOOGLE_OAUTH_AUTHORIZE_URL: `${GOOGLE}/auth`, GOOGLE_OAUTH_TOKEN_URL: `${GOOGLE}/token`,
  // Plans on, so accepting a request meets the Free limit. Dodo itself is never called.
  DODO_PAYMENTS_API_KEY: "test", DODO_PAYMENTS_WEBHOOK_KEY: "whsec_dGVzdA==", DODO_PAYMENTS_BASE_URL: "http://localhost:9", DODO_PRO_PRODUCT_ID: "pdt_check",
  DODO_PAYMENTS_PRODUCT_ID: "", DODO_PAYMENTS_ENVIRONMENT: "", DODO_PAYMENTS_ALLOW_TEST_MODE: "1", PLANS_ALLOW_TEST_MODE: "1", DIRECTORY_ENABLED: "",
} as NodeJS.ProcessEnv;
let server: ReturnType<typeof spawn> | undefined;
let serverLog = "";
async function start(env: NodeJS.ProcessEnv) {
  server = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout!.on("data", (d) => (serverLog += d));
  server.stderr!.on("data", (d) => (serverLog += d));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${BASE}/login`)).ok) return;
    } catch {}
    if (i > 120) throw new Error(`Server didn't start:\n${serverLog}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
const stopServer = () =>
  new Promise<void>((done) => {
    if (!server || server.exitCode !== null) return done();
    server.once("exit", () => done());
    server.kill();
  });

type Who = { id: number; jar: Jar; email: string; name: string };

async function main() {
  // Before anything that opens the database is loaded: it reads its path once.
  Object.assign(process.env, { OPERATOR_EMAIL: ENV.OPERATOR_EMAIL, DATABASE_PATH: DB_PATH, TURSO_DATABASE_URL: "", APP_URL: BASE, RESEND_API_KEY: "", BREVO_API_KEY: "", GMAIL_ADDRESS: "" });
  const { handleError } = await import("../src/lib/profiles");
  await start(ENV);
  await page("/portal", new Jar("nobody")); // the first query creates the tables
  const db = new DatabaseSync(DB_PATH, { timeout: 10_000 });
  const hash = await hashPassword(PW);
  let made = 0;
  const user = (name: string, developer: boolean): Who => {
    const email = `${name.toLowerCase().replace(/\W/g, "")}-${++made}@requests.test`;
    // developer_since is far ahead: a developer from after plans launched, so the Free limit applies.
    const id = Number(db.prepare("INSERT INTO users (email, name, password_hash, role, created_at, is_developer, developer_since, email_verified_at) VALUES (?, ?, ?, 'client', ?, ?, ?, ?)")
      .run(email, name, hash, Date.now(), developer ? 1 : 0, developer ? Date.now() + 1000 * DAY : null, Date.now()).lastInsertRowid);
    const token = crypto.randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(crypto.createHash("sha256").update(token).digest("hex"), id, Date.now() + DAY);
    return { id, jar: new Jar(token), email, name };
  };
  const PROFILE = { headline: "Web apps in Next.js", about: "", skills: "", from_price: "", taking: "on", public: "on" };
  const save = (who: Who, over: Record<string, string>) => {
    const f: Record<string, string> = { ...PROFILE, ...over };
    for (const box of ["taking", "public"]) if (f[box] !== "on") delete f[box];
    return act("saveProfile", f, who.jar);
  };

  /* ================================================================ */
  section("Profiles");
  const fine = ["asha", "a-b-c", "dev42", "a".repeat(30)];
  const wrong = ["ab", "a".repeat(31), "-a1", "a1-", "a--b", "Ünal", "a_b", "admin", "support", "justshipit-help", "just-ship-it"];
  check(fine.every((h) => handleError(h) === null), "ordinary handles are allowed", fine.filter((h) => handleError(h)));
  check(wrong.every((h) => handleError(h)), "short, long, odd, reserved and lookalike handles are refused", wrong.filter((h) => !handleError(h)));

  const asha = user("Asha Rao", true);
  const ben = user("Ben Dev", true);
  const plainClient = user("Plain Client", false);
  const nobody = await page("/d/nobody-here");
  check(nobody.status === 404, "an unknown handle is a 404", nobody.status);
  let r = await save(asha, { handle: "asha", public: "" });
  check(r.message !== "" && !r.error, "a profile can be saved while switched off", r.error || r.status);
  const hidden = await page("/d/asha");
  check(hidden.status === 404 && hidden.seen === nobody.seen, "a hidden profile looks exactly like one that doesn't exist", hidden.status);
  r = await save(asha, { handle: "asha", headline: "" });
  check(/headline/i.test(r.error), "it can't go public without a headline", r.error);
  r = await save(asha, { handle: "" });
  check(/handle/i.test(r.error), "or without a handle", r.error);

  db.prepare("UPDATE users SET business_name = 'Rao Studio', contact_email = 'hello-contact@requests.test' WHERE id = ?").run(asha.id);
  r = await save(asha, {
    handle: " Asha ", about: "<script>alert(1)</script> hi", skills: "Next.js, Postgres", from_price: "800",
    link_title_0: "Shop", link_url_0: "https://shop.example.com/x",
  });
  const pub = await page("/d/asha");
  check(pub.status === 200 && pub.seen.includes("Rao Studio") && pub.seen.includes("Web apps in Next.js") && pub.seen.includes("Postgres") && pub.seen.includes("$800"), "a public profile shows the business name, headline, skills and price", `${r.error} ${pub.status} ${pub.seen.slice(0, 200)}`);
  check(pub.status === 200 && !pub.text.includes(asha.email) && !pub.text.includes("hello-contact@"), "no email address is anywhere in the page");
  check(pub.text.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !pub.text.includes("<script>alert(1)"), "script in the text is shown, not run");
  check(/<a [^>]*href="https:\/\/shop\.example\.com\/x"[^>]*>/.test(pub.text) && /rel="noopener noreferrer nofollow ugc"/.test(pub.text), "past-work links pass nothing on");
  check(/<title>[^<]*Rao Studio[^<]*Web apps in Next\.js/.test(pub.text) && /property="og:title" content="[^"]*Rao Studio/.test(pub.text) && /property="og:image"/.test(pub.text), "a shared link previews with the name, headline and picture");
  check(pub.seen.includes("Request a project"), "it offers to request a project");
  await save(asha, { handle: "asha", taking: "" });
  const closed = await page("/d/asha");
  check(closed.status === 200 && !closed.seen.includes("Request a project") && /isn't taking new projects/.test(closed.seen), "not taking projects replaces the button", closed.seen.slice(0, 200));

  for (const [what, over] of Object.entries({
    "a javascript: link": { link_title_0: "x", link_url_0: "javascript:alert(1)" },
    "an http link": { link_title_0: "x", link_url_0: "http://x.test" },
    "a link without a title": { link_title_0: "", link_url_0: "https://x.test" },
    "a headline of 101 characters": { headline: "x".repeat(101) },
    "an about text of 1501": { about: "x".repeat(1501) },
    "9 skills": { skills: "a,b,c,d,e,f,g,h,i" },
    "a skill of 31 characters": { skills: "x".repeat(31) },
    "7 links": Object.fromEntries(Array.from({ length: 7 }, (_, i) => [[`link_title_${i}`, "t"], [`link_url_${i}`, "https://x.test"]]).flat()),
    "a price that isn't a number": { from_price: "cheap" },
  } as Record<string, Record<string, string>>)) {
    const bad = await save(asha, { handle: "asha", ...over });
    check(Boolean(bad.error) && !bad.error.startsWith("no action"), `${what} is refused`, bad.error);
  }

  r = await save(asha, { handle: "asha-rao" });
  let moved = await page("/d/asha");
  check(moved.status === 307 && moved.location === "/d/asha-rao", "an old handle forwards to the new one", `${moved.status} ${moved.location}`);
  r = await save(ben, { handle: "asha" });
  check(/taken/i.test(r.error), "nobody else can take an old handle", r.error);
  await save(asha, { handle: "asha-two" });
  await save(asha, { handle: "asha" });
  r = await save(asha, { handle: "asha-four" });
  check(/Too many|try again/i.test(r.error), "a 4th change of handle in 30 days is refused", r.error);
  await save(asha, { handle: "asha", public: "" });
  moved = await page("/d/asha-rao");
  check(moved.status === 404 && (await page("/d/asha")).status === 404, "switching off hides the old handles too", moved.status);
  await save(asha, { handle: "asha" });
  const race = await Promise.all([save(ben, { handle: "same-one" }), save(user("Cy Dev", true), { handle: "same-one" })]);
  check(race.filter((x) => x.message).length === 1 && race.filter((x) => /taken/i.test(x.error)).length === 1, "two developers can't get the same handle at once", race.map((x) => x.error || "saved").join(" | "));
  const hoarder = user("Hoarder Dev", true);
  await Promise.all(Array.from({ length: 40 }, (_, i) => save(hoarder, { handle: `hoard-${i}` })));
  const held = Number((db.prepare("SELECT COUNT(*) n FROM profile_handles WHERE user_id = ?").get(hoarder.id) as { n: number }).n);
  check(held > 0 && held <= 4, "40 first saves at once can't reserve more than a handle and its 3 changes", held);
  r = await save(plainClient, { handle: "client-one" });
  check(Boolean(ACTION.saveProfile) && !r.message && (await page("/d/client-one")).status === 404, "a client account has no profile");
  check((await page("/studio/profile", asha.jar)).seen.includes("it will appear in the developer list when that opens"), "the switch says what it makes public");

  /* ================================================================ */
  section("Sending a request");
  const one = <T = Record<string, string | number | null>>(sql: string, ...p: (string | number)[]) => db.prepare(sql).get(...p) as T;
  const n = (sql: string, ...p: (string | number)[]) => Number(one<{ n: number } | undefined>(sql, ...p)?.n ?? 0);
  const exec = (sql: string, ...p: (string | number | null)[]) => db.prepare(sql).run(...p);
  /** Emails go out just after the reply: waits for `count()` to reach `expected`, then a moment more so an extra one would show. */
  const settled = async (count: () => number, expected: number) => {
    for (let i = 0; i < 200 && count() < expected; i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 300));
    return count();
  };
  const mails = (to: string, like = "%") => n("SELECT COUNT(*) n FROM emails WHERE to_email = ? AND subject LIKE ?", to, like);
  const lastMail = (to: string) => String(one("SELECT body_text t FROM emails WHERE to_email = ? ORDER BY id DESC LIMIT 1", to)?.t ?? "");
  const waiting = (who: { id: number }) => n("SELECT COUNT(*) n FROM project_requests WHERE client_id = ? AND status = 'waiting'", who.id);
  const dayFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
  const NEEDED_BY = dayFromNow(90);
  const BRIEF = { handle: "asha", name: "Booking site", details: "A small site where my salon's customers can book a slot.", budget: "$2,000", due_date: NEEDED_BY };
  const brief = (jar: Jar, over: Record<string, string> = {}, ip?: string) => act("saveBrief", { ...BRIEF, ...over }, jar, { ip });
  const send = (jar: Jar) => act("sendDraft", {}, jar);
  /** A brief and Send in one go, for a client who is signed in. */
  const ask = async (who: Who, over: Record<string, string> = {}) => ((r) => (r.redirect ? send(who.jar) : r))(await brief(who.jar, over));
  let devs = 0;
  /** A developer with a public profile. */
  const publicDev = async () => {
    const d = user(`Dev ${++devs}`, true);
    const handle = `dev-n${devs}`;
    const saved = await save(d, { handle });
    if (!saved.message) check(false, `test developer ${handle} is ready`, saved.error);
    return { ...d, handle };
  };

  const form = await page("/d/asha/request");
  check(form.status === 200 && form.seen.includes("Rao Studio will see your name, email and this brief."), "the form says who sees what", form.status);
  for (const [what, over] of Object.entries({
    "a name of 1 character": { name: "x" }, "a name of 161": { name: "x".repeat(161) }, "a brief of 19 characters": { details: "x".repeat(19) },
    "a brief of 4001": { details: "x".repeat(4001) }, "a date that isn't one": { due_date: "2027-13-45" },
    "a half-typed year": { due_date: "0229-02-13" }, "a date last week": { due_date: dayFromNow(-7) }, "a year too far off": { due_date: "9999-01-01" }, "a budget in words": { budget: "loads" }, "an unknown developer": { handle: "nobody-here" },
  } as Record<string, Record<string, string>>)) {
    r = await brief(new Jar(), over);
    check(Boolean(r.error) && !r.error.startsWith("no action") && !r.redirect, `${what} is refused`, r.error);
  }
  r = await brief(new Jar(), { due_date: "0229-02-13" });
  check(r.error === "Pick a date that hasn't passed, or leave it empty.", "and a date in the past says why", r.error);
  // Yesterday in UTC is still today for someone west of it.
  for (const [what, due_date] of [["today", dayFromNow(0)], ["today, in a timezone behind UTC", dayFromNow(-1)], ["no date", ""]]) {
    r = await brief(new Jar(), { due_date });
    check(r.redirect === "/request", `${what} is fine as the date`, r.error);
  }
  db.prepare("DELETE FROM request_drafts").run();
  await save(asha, { handle: "asha", taking: "" });
  check(Boolean((r = await brief(new Jar())).error) && !r.redirect, "so is a developer who isn't taking projects", r.redirect);
  check((await page("/d/asha/request")).location === "/d/asha", "whose form goes back to the profile");
  await save(asha, { handle: "asha" });

  const cleo = user("Cleo Client", false);
  r = await brief(cleo.jar);
  check(r.redirect === "/request", "a good brief moves on", r.error || r.redirect);
  const review = await page("/request", cleo.jar);
  check(review.seen.includes("Booking site") && review.seen.includes("Rao Studio") && waiting(cleo) === 0, "it's shown once more before anything is sent", review.seen.slice(0, 200));
  const burst = await Promise.all(Array.from({ length: 6 }, () => send(cleo.jar)));
  check(waiting(cleo) === 1 && burst.some((x) => x.redirect === "/portal?request=sent"), "6 Sends at once make one request", `${waiting(cleo)} ${burst.map((x) => x.redirect || x.error)}`);
  const sent = one("SELECT * FROM project_requests WHERE client_id = ?", cleo.id);
  check(sent?.name === "Booking site" && sent?.budget_cents === 200000 && sent?.due_date === NEEDED_BY && sent?.developer_id === asha.id, "with the brief's details", JSON.stringify(sent));
  check(n("SELECT COUNT(*) n FROM request_drafts WHERE developer_id = ?", asha.id) === 0, "and the draft is gone");
  check((await settled(() => mails(asha.email, "%request%"), 1)) === 1 && lastMail(asha.email).includes(cleo.email) && lastMail(asha.email).includes("/studio/requests"), "the developer gets one email with the client's address and a link", mails(asha.email));
  r = await ask(cleo);
  check(/already have a request waiting/.test(r.error) && waiting(cleo) === 1, "a second one has to wait for the first", r.error);
  check((await page("/request", cleo.jar)).seen.includes("Booking site"), "and its text is kept");
  const twin = new Jar(cleo.jar.c.jsia_session);
  exec("UPDATE project_requests SET status = 'withdrawn' WHERE client_id = ?", cleo.id);
  await brief(twin);
  await Promise.all([send(cleo.jar), send(twin)]);
  check(waiting(cleo) === 1, "two different briefs sent at once make one request", waiting(cleo));

  const dora = user("Dora Client", false);
  await brief(dora.jar);
  await save(asha, { handle: "asha", public: "" });
  r = await send(dora.jar);
  check(/isn't taking/.test(r.error) && waiting(dora) === 0 && (await page("/request", dora.jar)).seen.includes("Booking site"), "if the profile closes first, nothing is sent and the text is kept", r.error);
  await save(asha, { handle: "asha" });
  r = await ask(asha);
  check(/yourself/.test(r.error), "nobody can ask themselves", r.error);

  const eager = user("Eager Client", false);
  const many = [];
  for (let i = 0; i < 6; i++) many.push(await publicDev());
  const tries: Reply[] = [];
  for (const d of many) {
    tries.push(await ask(eager, { handle: d.handle }));
    exec("UPDATE project_requests SET status = 'withdrawn' WHERE client_id = ?", eager.id);
  }
  check(tries.slice(0, 5).every((x) => !x.error) && /5 requests/.test(tries[5].error), "a 6th request in a day is refused", tries.map((x) => x.error || "sent").join(" | "));
  const stuck = user("Stuck Client", false);
  const pair: Reply[] = [];
  for (let i = 0; i < 4; i++) {
    pair.push(await ask(stuck, { handle: many[0].handle }));
    exec("UPDATE project_requests SET status = 'withdrawn' WHERE client_id = ?", stuck.id);
  }
  check(pair.slice(0, 3).every((x) => !x.error) && /3 times/.test(pair[3].error), "so is a 4th to the same developer", pair.map((x) => x.error || "sent").join(" | "));
  const famous = await publicDev();
  for (let i = 0; i < 21; i++) await ask(user(`Fan ${i}`, false), { handle: famous.handle });
  check(n("SELECT COUNT(*) n FROM project_requests WHERE developer_id = ?", famous.id) === 21 && (await settled(() => mails(famous.email), 20)) === 20, "21 requests in a day all arrive, with 20 emails", mails(famous.email));

  const flood: Reply[] = [];
  for (let i = 0; i < 11; i++) flood.push(await brief(new Jar(), {}, "10.9.9.9"));
  check(flood.slice(0, 10).every((x) => x.redirect) && /Too many/.test(flood[10].error), "an 11th brief from one address in an hour is refused", flood[10].error);
  const stranger = new Jar();
  stranger.c.jsia_draft = "x".repeat(43);
  check(![await page("/request"), await page("/request", stranger)].some((x) => x.seen.includes("Booking site") || x.status >= 500), "without its token, a draft can't be read");
  const old = new Jar();
  await brief(old);
  check((await page("/request", old)).seen.includes("Booking site"), "a visitor sees their own draft");
  exec("UPDATE request_drafts SET expires_at = ?", Date.now() - 1);
  check(!(await page("/request", old)).seen.includes("Booking site"), "until it expires");
  await brief(new Jar());
  check(n("SELECT COUNT(*) n FROM request_drafts") === 1, "expired drafts are deleted", n("SELECT COUNT(*) n FROM request_drafts"));
  const unsure = user("Unsure Client", false);
  exec("UPDATE users SET email_verified_at = NULL WHERE id = ?", unsure.id);
  await brief(unsure.jar);
  r = await send(unsure.jar);
  check(r.redirect === "/verify" && waiting(unsure) === 0, "an unconfirmed email address sends nothing", r.redirect || r.error);

  /* ================================================================ */
  section("Joining as a client");
  type Account = { id: number; is_developer: number; developer_since: number | null; email_verified_at: number | null; name: string } | undefined;
  const account = (email: string) => one<Account>("SELECT * FROM users WHERE email = ?", email);
  const linkIn = async (email: string) => {
    await settled(() => mails(email), 1);
    return lastMail(email).match(/\/verify\?token=([A-Za-z0-9_-]+)/)?.[1] ?? "";
  };
  const join = (email: string, jar: Jar, over: Record<string, string> = {}) => act("signUp", { name: "Nina New", email, password: PW, terms: "on", kind: "client", request: "1", ...over }, jar);
  const signIn = (email: string, jar = new Jar(), next = "") => act("login", { email, password: PW, next }, jar).then((x) => ({ jar, to: x.redirect, error: x.error }));
  const host = await publicDev();

  const nina = new Jar();
  await brief(nina, { handle: host.handle });
  const choices = await page("/request", nina);
  check(choices.seen.includes("Continue with Google") && choices.seen.includes("Create account") && choices.seen.indexOf("Continue with Google") < choices.seen.indexOf("Create account") && /href="\/login\?next=(%2F|\/)request"/.test(choices.text), "a visitor is offered Google first, then email, then signing in", choices.seen.slice(0, 300));
  r = await join("nina@requests.test", nina);
  const askedInbox = r.message;
  check(/Check your inbox/.test(r.message) && !account("nina@requests.test"), "email sign-up waits for its link", r.error);
  const ninaLink = await linkIn("nina@requests.test");
  check(!/developer account/.test(lastMail("nina@requests.test")), "whose email doesn't call them a developer");
  check((await page(`/verify?token=${ninaLink}`)).seen.includes("request"), "the link's page says the request is sent on confirming");
  r = await act("confirmEmail", { token: ninaLink, password: "wrong-pass-123" }, new Jar());
  check(Boolean(r.error) && !account("nina@requests.test") && n("SELECT COUNT(*) n FROM project_requests WHERE developer_id = ?", host.id) === 0, "the wrong password makes no account and sends nothing", r.error);
  r = await act("confirmEmail", { token: ninaLink, password: PW }, new Jar()); // another device: no cookies at all
  const ninaId = account("nina@requests.test")?.id ?? 0;
  check(account("nina@requests.test")?.is_developer === 0 && account("nina@requests.test")?.developer_since === null && waiting({ id: ninaId }) === 1, "confirming on another device makes a client account and sends the request", r.error || r.redirect);
  check((await page(r.redirect)).seen.includes("request is sent"), "and the sign-in page says so", r.redirect);
  check((await settled(() => mails(host.email), 1)) === 1, "the developer hears about it once", mails(host.email));

  const omar = new Jar();
  await brief(omar, { handle: host.handle, name: "Omar's shop" });
  await join("omar@requests.test", omar);
  const omarLink = await linkIn("omar@requests.test");
  exec("UPDATE developer_profiles SET taking = 0 WHERE user_id = ?", host.id);
  r = await act("confirmEmail", { token: omarLink, password: PW }, new Jar());
  const omarId = account("omar@requests.test")?.id ?? 0;
  check(omarId > 0 && waiting({ id: omarId }) === 0 && (await page(r.redirect)).seen.includes("wasn't sent"), "if the developer closed meanwhile, the account is made and nothing is sent", r.error || r.redirect);
  const omarIn = await signIn("omar@requests.test");
  check(omarIn.to === "/request" && (await page("/request", omarIn.jar)).seen.includes("Omar's shop"), "and signing in on another device shows the text", omarIn.to || omarIn.error);
  exec("UPDATE developer_profiles SET taking = 1 WHERE user_id = ?", host.id);

  const late = new Jar();
  await brief(late, { handle: host.handle });
  exec("UPDATE request_drafts SET expires_at = ? WHERE developer_id = ? AND user_id IS NULL", Date.now() + 60_000, host.id);
  await join("late@requests.test", late);
  check(n("SELECT MIN(expires_at) n FROM request_drafts WHERE developer_id = ? AND user_id IS NULL", host.id) > Date.now() + DAY - 60_000, "a brief lives as long as the link that sends it");

  const gita = new Jar();
  await brief(gita, { handle: host.handle });
  let g = await viaGoogle("/api/auth/google?signup=1&client=1&next=/request", { email: "gita@requests.test" }, gita);
  check(g.location === "/request?error=terms" && !account("gita@requests.test"), "Google sign-up needs the terms ticked", g.location);
  check((await page("/request?error=terms", gita)).seen.includes("Tick the box"), "and says so on the same page");
  g = await viaGoogle("/api/auth/google?signup=1&client=1&terms=1&next=/request", { email: "gita@requests.test" }, gita);
  const gitaId = account("gita@requests.test")?.id ?? 0;
  check(g.location === "/request" && account("gita@requests.test")?.is_developer === 0 && waiting({ id: gitaId }) === 0, "with Google they come back to the brief as a client, nothing sent yet", g.location);
  r = await send(gita);
  check(waiting({ id: gitaId }) === 1, "until they press Send", r.error);

  const knownDev = user("Known Dev", true);
  const kjar = new Jar();
  await brief(kjar, { handle: host.handle });
  r = await join(knownDev.email, kjar);
  check(r.message === askedInbox && account(knownDev.email)?.is_developer === 1 && account(knownDev.email)?.name === "Known Dev", "an address with an account gets the same reply, and that account is untouched", r.message || r.error);
  let back = await signIn(knownDev.email, kjar, "/request");
  check(back.to === "/request" && (await page("/request", kjar)).seen.includes("Ready to send?") && account(knownDev.email)?.is_developer === 1, "signing in instead returns to the brief", back.to || back.error);
  back = await signIn(knownDev.email, new Jar());
  check(back.to === "/studio" || back.to === "/request", "a normal sign-in still works", back.to);
  const googleDev = await viaGoogle("/api/auth/google?signup=1&client=1&terms=1", { email: knownDev.email });
  check(googleDev.location === "/studio" && account(knownDev.email)?.is_developer === 1, "an existing developer using the client button stays a developer", googleDev.location);

  await act("signUp", { name: "Devi Dev", email: "devi@requests.test", password: PW, terms: "on" }, new Jar());
  await act("confirmEmail", { token: await linkIn("devi@requests.test"), password: PW }, new Jar());
  check(account("devi@requests.test")?.is_developer === 1 && Number(account("devi@requests.test")?.developer_since) > 0, "the developer sign-up still makes developers");
  g = await viaGoogle("/api/auth/google?signup=1&terms=1", { email: "gdev@requests.test" });
  check(g.location === "/studio" && account("gdev@requests.test")?.is_developer === 1, "with Google too", g.location);
  // A sign-up started just before this version went live: its row and cookie know nothing of kinds.
  const oldToken = crypto.randomBytes(32).toString("base64url");
  exec("INSERT INTO pending_signups (token_hash, email, name, password_hash, terms_accepted_at, expires_at) VALUES (?, 'before@requests.test', 'Before', ?, ?, ?)", crypto.createHash("sha256").update(oldToken).digest("hex"), hash, Date.now(), Date.now() + DAY);
  await act("confirmEmail", { token: oldToken, password: PW }, new Jar());
  check(account("before@requests.test")?.is_developer === 1, "so does one that was waiting before the change");
  const oldCookie = new Jar();
  const start1 = await page("/api/auth/google?signup=1&terms=1", oldCookie);
  const flow = JSON.parse(Buffer.from(oldCookie.c.jsia_google ?? "", "base64url").toString() || "{}");
  delete flow.client;
  oldCookie.c.jsia_google = b64(flow);
  googleNext = { sub: "g-old", email: "oldflow@requests.test", name: "Old Flow", email_verified: true };
  const back1 = (await fetch(start1.location, { redirect: "manual" })).headers.get("location") ?? "";
  await page(back1.replace(BASE, ""), oldCookie);
  check(account("oldflow@requests.test")?.is_developer === 1, "and a Google sign-up already under way");

  check((await page("/signup/client")).seen.includes("Create account"), "clients can join without a brief");
  await join("plain@requests.test", new Jar(), { request: "" });
  await act("confirmEmail", { token: await linkIn("plain@requests.test"), password: PW }, new Jar());
  const plainIn = await signIn("plain@requests.test");
  check(plainIn.to === "/portal" && account("plain@requests.test")?.is_developer === 0, "and land on their portal", plainIn.to || plainIn.error);

  /* ================================================================ */
  section("Answering a request");
  /** A client with a request waiting at this developer. */
  const asked = async (dev: { handle: string }, over: Record<string, string> = {}) => {
    const c = user(`Asker ${made}`, false);
    const x = await ask(c, { handle: dev.handle, ...over });
    const id = n("SELECT id n FROM project_requests WHERE client_id = ? AND status = 'waiting'", c.id);
    if (!id) check(false, "a test request is waiting", x.error);
    return { ...c, request: id };
  };
  const row = (id: number) => one<{ status: string; project_id: number | null; note: string | null }>("SELECT * FROM project_requests WHERE id = ?", id);
  const linked = (dev: { id: number }, c: { id: number }) => n("SELECT COUNT(*) n FROM developer_clients WHERE developer_id = ? AND client_id = ?", dev.id, c.id);
  const projects = (dev: { id: number }) => n("SELECT COUNT(*) n FROM projects WHERE developer_id = ?", dev.id);
  const activeOf = (dev: { id: number }) => n("SELECT COUNT(*) n FROM projects WHERE developer_id = ? AND status IN ('intake','building','review')", dev.id);

  const drew = await publicDev();
  const rival = await publicDev();
  const c1 = await asked(drew);
  const inbox = await page("/studio/requests", drew.jar);
  check(inbox.seen.includes("Booking site") && inbox.seen.includes(c1.email) && inbox.seen.includes("$2,000"), "the developer sees the brief, the budget and who's asking", inbox.seen.slice(0, 200));
  check(/Requests 1 waiting for your answer/.test((await page("/studio", drew.jar)).seen), "and the menu counts it");
  check(!(await page("/studio/requests", rival.jar)).seen.includes("Booking site"), "another developer doesn't see it");
  for (const name of ["acceptRequest", "declineRequest"]) {
    r = await act(name, { id: c1.request }, rival.jar);
    check(Boolean(ACTION[name]) && row(c1.request).status === "waiting" && projects(rival) === 0, `and can't ${name === "acceptRequest" ? "accept" : "decline"} it`, r.error);
  }
  await act("acceptRequest", { id: c1.request }, c1.jar);
  check(row(c1.request).status === "waiting", "nor can the client accept their own");

  const accepts = await Promise.all(Array.from({ length: 8 }, () => act("acceptRequest", { id: c1.request }, drew.jar)));
  const pid = row(c1.request).project_id ?? 0;
  const project = one("SELECT * FROM projects WHERE id = ?", pid);
  check(row(c1.request).status === "accepted" && projects(drew) === 1 && linked(drew, c1) === 1, "8 accepts at once make one project and one client", `${projects(drew)} ${accepts.map((x) => x.redirect || x.error)}`);
  check(project?.name === "Booking site" && String(project?.summary).includes("salon") && project?.budget_cents === 200000 && project?.due_date === NEEDED_BY && project?.status === "intake" && project?.client_id === c1.id, "with everything from the brief", JSON.stringify(project));
  check(accepts.some((x) => x.redirect === `/studio/projects/${pid}`) && n("SELECT COUNT(*) n FROM activity WHERE project_id = ?", pid) === 1, "and opens it");
  check((await settled(() => mails(c1.email), 1)) === 1 && lastMail(c1.email).includes(`/portal/projects/${pid}`), "the client gets one email linking to it", mails(c1.email));
  check((await page(`/portal/projects/${pid}`, c1.jar)).seen.includes("Booking site"), "and can open it");

  const c2 = await asked(drew);
  r = await act("declineRequest", { id: c2.request, note: "x".repeat(501) }, drew.jar);
  check(/500/.test(r.error) && row(c2.request).status === "waiting", "a note over 500 characters is refused", r.error);
  await act("declineRequest", { id: c2.request, note: "Booked until May, sorry." }, drew.jar);
  check(row(c2.request).status === "declined" && (await settled(() => mails(c2.email), 1)) === 1 && lastMail(c2.email).includes("Booked until May"), "declining emails the client the note", lastMail(c2.email));
  r = await act("acceptRequest", { id: c2.request }, drew.jar);
  check(Boolean(r.error) && row(c2.request).status === "declined" && linked(drew, c2) === 0, "a declined request can't be accepted after all", r.error);
  const c3 = await asked(drew);
  exec("UPDATE project_requests SET expires_at = ? WHERE id = ?", Date.now() - 1, c3.request);
  r = await act("acceptRequest", { id: c3.request }, drew.jar);
  check(Boolean(r.error) && row(c3.request).project_id === null, "nor can an overdue one", r.error);

  const rush = await Promise.all([asked(drew), asked(drew), asked(drew), asked(drew)]);
  const answers = await Promise.all(rush.map((c) => act("acceptRequest", { id: c.request }, drew.jar)));
  check(activeOf(drew) === 2, "accepting 4 at once never passes the Free limit of 2 active", activeOf(drew));
  const refused = rush.filter((c) => row(c.request).status === "waiting");
  check(refused.length === 3 && refused.every((c) => linked(drew, c) === 0) && answers.filter((x) => /Pro/.test(x.error)).length === 3, "the others stay waiting, and the developer is told why", answers.map((x) => x.error || "ok").join(" | "));
  check((await page("/studio/requests", drew.jar)).text.includes("/account#plan"), "with a link to Pro");
  exec("UPDATE projects SET status = 'shipped' WHERE developer_id = ?", drew.id);
  await act("acceptRequest", { id: refused[0].request }, drew.jar);
  check(row(refused[0].request).status === "accepted", "once there's room, it can be accepted");

  /* ================================================================ */
  section("The client's side");
  const ella = await publicDev();
  const finn = await publicDev();
  const w1 = await asked(ella, { name: "First idea" });
  const other = await asked(finn, { name: "Someone else's idea" });
  let portal = await page("/portal?request=sent", w1.jar);
  check(portal.seen.includes("First idea") && portal.seen.includes("Waiting for an answer") && /Request sent/.test(portal.seen), "the portal shows the request and its state", portal.seen.slice(0, 300));
  check(!(await page("/portal", other.jar)).seen.includes("First idea"), "only to the person who sent it");
  await act("withdrawRequest", { id: w1.request }, other.jar, { plain: true });
  check(Boolean(ACTION.withdrawRequest) && row(w1.request).status === "waiting", "and only they can withdraw it");
  const before = mails(ella.email);
  await act("withdrawRequest", { id: w1.request }, w1.jar, { plain: true });
  await act("withdrawRequest", { id: w1.request }, w1.jar, { plain: true });
  check(row(w1.request).status === "withdrawn" && (await settled(() => mails(ella.email), before)) === before && mails(w1.email) === 0, "withdrawing emails nobody");
  portal = await page("/portal", w1.jar);
  check(portal.seen.includes("Withdrawn") && portal.seen.includes("Use my last brief"), "the portal explains how to use the brief again");
  check((await page("/d/dev-n1/request", w1.jar)).text.includes("/d/dev-n1/request?from=last"), "another developer's form offers it");
  const again = await page(`/d/${finn.handle}/request?from=last`, w1.jar);
  check(/value="First idea"/.test(again.text) && again.text.includes("salon&#x27;s customers") && /value="2000"/.test(again.text) && again.text.includes(`value="${NEEDED_BY}"`), "and is filled in with it");
  db.prepare("UPDATE project_requests SET due_date = '0229-02-13' WHERE id = ?").run(w1.request);
  const stale = await page(`/d/${finn.handle}/request?from=last`, w1.jar);
  check(/value="First idea"/.test(stale.text) && !stale.text.includes("0229-02-13"), "without its date once that has passed");
  check(!/value="(First|Someone)/.test((await page(`/d/${finn.handle}/request?from=last`, user("Empty Client", false).jar)).text) && !/value="First/.test((await page(`/d/${finn.handle}/request?from=last`)).text), "but never with someone else's");
  r = await ask(w1, { handle: finn.handle });
  check(waiting(w1) === 1 && !r.error, "after withdrawing they can ask another developer", r.error);

  const mixed = await asked(ella);
  await Promise.all([act("acceptRequest", { id: mixed.request }, ella.jar), act("withdrawRequest", { id: mixed.request }, mixed.jar, { plain: true })]);
  const end = row(mixed.request);
  check((end.status === "accepted" && projects(ella) === 1) || (end.status === "withdrawn" && projects(ella) === 0), "accepting and withdrawing at once ends in exactly one of them", `${end.status} ${projects(ella)}`);

  const slow = await asked(finn, { name: "Slow one" });
  exec("UPDATE project_requests SET expires_at = ? WHERE id = ?", Date.now() - 1, slow.request);
  check((await page("/portal", slow.jar)).seen.includes("No answer in time"), "an overdue request shows as unanswered before the daily run");
  r = await ask(slow, { handle: ella.handle });
  check(waiting(slow) === 1 && row(slow.request).status === "expired", "and doesn't block a new one", r.error);
  check((await settled(() => mails(slow.email), 1)) === 1 && /in time/.test(lastMail(slow.email)), "its client is told once", mails(slow.email));
  const slow2 = await asked(finn);
  exec("UPDATE project_requests SET expires_at = ? WHERE id = ?", Date.now() - 1, slow2.request);
  const lib = await import("../src/lib/requests");
  const overdue = n("SELECT COUNT(*) n FROM project_requests WHERE status = 'waiting' AND expires_at <= ?", Date.now());
  const ran = await Promise.all([lib.expireRequests(), lib.expireRequests()]);
  check(overdue > 0 && ran[0] + ran[1] === overdue && row(slow2.request).status === "expired" && mails(slow2.email) === 1, "two daily runs at once mark and email it once", `${ran} of ${overdue}, ${mails(slow2.email)}`);
  check(row(other.request).status === "waiting", "and leave the rest alone");
  await brief(new Jar(), { handle: finn.handle });
  const unsentNow = () => n("SELECT COUNT(*) n FROM request_drafts");
  const live = unsentNow();
  exec("INSERT INTO request_drafts (token_hash, developer_id, name, details, expires_at) VALUES ('old', ?, 'Old', 'Old brief', ?)", finn.id, Date.now() - 1);
  await lib.expireRequests();
  check(live > 0 && unsentNow() === live, "the daily run deletes unsent briefs past their 24 hours, and only those", unsentNow());

  const devAsClient = user("Both Sides", true);
  check(!(await page("/studio", devAsClient.jar)).text.includes('aria-label="Switch side"'), "a developer who is nobody's client has no portal switch");
  await ask(devAsClient, { handle: finn.handle });
  check((await page("/studio", devAsClient.jar)).text.includes('aria-label="Switch side"') && (await page("/portal", devAsClient.jar)).seen.includes("Booking site"), "until they send a request, which they can see there");
  const unsent = user("Unsent Client", false);
  await brief(unsent.jar, { handle: finn.handle });
  check(/href="\/request"/.test((await page("/portal", unsent.jar)).text), "a brief not sent yet is one click away on the portal");

  /* ================================================================ */
  section("The site's words");
  const words: Record<string, string> = {};
  for (const p of ["/", "/terms", "/privacy", "/signup", "/signup/client", "/login", `/d/${finn.handle}`]) {
    words[p] = (await page(p)).seen;
    const found = words[p].match(/marketplace|\bhir(e|ing)\b|no open sign-up/i)?.[0];
    check(words[p].length > 200 && !found, `${p} doesn't call the site something it isn't`, found);
  }
  check(/your (own )?page/i.test(words["/"]) && /developer's page or/.test(words["/"]), "the home page says developers get a page and how clients join");
  check(words["/terms"].includes("don't check or recommend") && words["/terms"].includes("take a page down") && /suspend an account/.test(words["/terms"]) && /Report this page/.test(words["/terms"]), "the terms cover developer pages, reports and suspension");
  check(words["/privacy"].includes("24 hours") && /anyone with the link/.test(words["/privacy"]) && /name, email/.test(words["/privacy"]) && /12 months/.test(words["/privacy"]), "the privacy notice covers pages, requests, unsent briefs and reports");

  /* ================================================================ */
  section("Reports");
  const OPERATOR = "operator@requests.test";
  const reportsOf = (who: { id: number }) => n("SELECT COUNT(*) n FROM reports WHERE user_id = ?", who.id);
  const REPORT = { reason: "scam", details: "Asked me to pay before any work.", email: "visitor@out.test" };
  const report = (handle: string, over: Record<string, string> = {}, ip?: string) => act("reportPage", { ...REPORT, handle, ...over }, new Jar(), { ip });
  const gus = await publicDev();
  check((await page(`/d/${gus.handle}`)).text.includes(`/d/${gus.handle}/report`) && (await page(`/d/${gus.handle}/report`)).seen.includes("Report"), "a developer page links to its report form");
  check((await page("/d/nobody-here/report")).status === 404, "a page that doesn't exist can't be reported");
  for (const [what, over] of Object.entries({ "an unknown reason": { reason: "boring" }, "9 characters": { details: "x".repeat(9) }, "2001 characters": { details: "x".repeat(2001) }, "a bad email": { email: "nope" }, "a missing page": { handle: "nobody-here" } } as Record<string, Record<string, string>>)) {
    r = await report(gus.handle, over);
    check(Boolean(ACTION.reportPage) && Boolean(r.error) && reportsOf(gus) === 0, `a report with ${what} is refused`, r.error || r.message);
  }
  const mailed = mails(OPERATOR);
  const thanks = (await report(gus.handle)).message;
  check(/look at it/.test(thanks) && reportsOf(gus) === 1, "a report is stored", thanks);
  await save(gus, { handle: gus.handle, headline: "Nothing to see" });
  check(String(one<{ copy: string } | undefined>("SELECT copy FROM reports WHERE user_id = ?", gus.id)?.copy).includes("Web apps in Next.js"), "with the page as it was, whatever its owner changes later");
  const copies = await Promise.all(Array.from({ length: 12 }, () => report(gus.handle, { email: "VISITOR@out.test" })));
  check(reportsOf(gus) === 1 && copies.every((x) => x.message === thanks), "the same person reporting again gets the same reply and adds nothing", reportsOf(gus));
  await report(gus.handle, { email: "second@out.test" });
  check(reportsOf(gus) === 2 && (await settled(() => mails(OPERATOR), mailed + 1)) === mailed + 1 && lastMail(OPERATOR).includes(gus.handle), "the operator is told once per account", mails(OPERATOR) - mailed);
  check(mails(gus.email) === 0 && !/report/i.test((await page("/studio", gus.jar)).seen), "and its owner isn't told");
  const five: string[] = [];
  for (let i = 0; i < 6; i++) five.push((await report(gus.handle, { email: `ip${i}@out.test` }, "203.0.113.9")).error);
  check(five.slice(0, 5).every((e) => !e) && Boolean(five[5]), "one address can send 5 an hour", five.join("|"));
    for (let i = 0; i < 11; i++) {
    const d = await publicDev();
    await report(d.handle);
  }
  check((await settled(() => mails(OPERATOR), mailed + 10)) === mailed + 10, "at most 10 report emails a day", mails(OPERATOR) - mailed);
  const { dailyReports } = await import("../src/lib/reports");
  await Promise.all([dailyReports(), dailyReports()]);
  await dailyReports();
  check(mails(OPERATOR) === mailed + 11 && /2 reports/.test(lastMail(OPERATOR)), "the daily run mentions the rest, once", `${mails(OPERATOR) - mailed} ${lastMail(OPERATOR).slice(0, 80)}`);

  const spammer = await asked(gus, { name: "Buy followers" });
  r = await act("reportRequest", { id: spammer.request, reason: "spam", details: "" }, finn.jar);
  check(Boolean(r.error) && reportsOf(spammer) === 0, "a developer can't report someone else's request", r.error);
  r = await act("reportRequest", { id: spammer.request, reason: "spam", details: "" }, gus.jar);
  check(reportsOf(spammer) === 1 && row(spammer.request).status === "waiting" && one<{ copy: string }>("SELECT copy FROM reports WHERE user_id = ?", spammer.id).copy.includes("Buy followers"), "but can report their own, which doesn't answer it", r.error);

  /* ================================================================ */
  section("Hidden pages and suspended accounts");
  const hana = await publicDev();
  const waiting1 = user("Writes Early", false);
  await brief(waiting1.jar, { handle: hana.handle });
  const hanasClient = await asked(hana);
  await act("acceptRequest", { id: hanasClient.request }, hana.jar);
  const hide = (who: { id: number }, reason: string | null) => exec("UPDATE developer_profiles SET hidden_at = ?, hidden_reason = ? WHERE user_id = ?", reason && Date.now(), reason, who.id);
  hide(hana, "Uses another company's name.");
  const gone = await page(`/d/${hana.handle}`);
  const missing = await page("/d/nobody-here");
  check(gone.status === 404 && gone.seen === missing.seen, "a hidden page looks like one that doesn't exist", gone.status);
  check((await page(`/d/${hana.handle}/request`)).status === 404 && (await page(`/d/${hana.handle}/report`)).status === 404, "and so do its forms");
  r = await send(waiting1.jar);
  check(Boolean(r.error) && waiting(waiting1) === 0, "an unsent brief to it can't be sent", r.error);
  await save(hana, { handle: hana.handle });
  check((await page(`/d/${hana.handle}`)).status === 404, "its owner can't bring it back by saving");
  const told = await page("/studio/profile", hana.jar);
  check(told.seen.includes("Uses another company's name.") && told.seen.includes("justshipitanon-support@"), "but sees why, and who to write to");
  check((await page("/studio", hana.jar)).seen.includes("Booking site"), "and keeps their projects");
  hide(hana, null);
  check((await page(`/d/${hana.handle}`)).status === 200, "restoring brings it back");

  const suspend = (who: { id: number }, reason: string | null) => exec("UPDATE users SET suspended_at = ?, suspended_reason = ? WHERE id = ?", reason && Date.now(), reason, who.id);
  const hanaPid = Number(one("SELECT id FROM projects WHERE developer_id = ?", hana.id)?.id);
  await act("createInvoice", { project_id: hanaPid, title: "Deposit", amount: "100", send: "on" }, hana.jar, { plain: true });
  const invoice = n("SELECT id n FROM invoices WHERE project_id = ?", hanaPid);
  const invite = crypto.randomBytes(32).toString("base64url");
  exec("INSERT INTO invites (token_hash, developer_id, email, name, created_at, expires_at) VALUES (?, ?, 'invitee@requests.test', 'Invitee', ?, ?)", crypto.createHash("sha256").update(invite).digest("hex"), hana.id, Date.now(), Date.now() + DAY);
  check((await page(`/invite/${invite}`)).seen.includes("Create my account"), "(an invite works before)");
  check(!(await page(`/invoices/${invoice}`, hanasClient.jar)).seen.includes("suspended"), "(an invoice shows no warning before)");
  suspend(hana, "Took money and vanished.");
  check((await page("/studio", hana.jar)).location === "/login", "suspending ends sessions that were already open");
  const hanaMails = mails(hana.email);
  let back2 = await signIn(hana.email);
  check(back2.to === "/login?error=suspended" && !back2.jar.c.jsia_session, "the right password doesn't sign in", back2.to || back2.error);
  const why = await page("/login?error=suspended", back2.jar);
  check(why.seen.includes("Took money and vanished.") && why.seen.includes("justshipitanon-support@"), "and says why, and who to write to");
  check(!(await page("/login?error=suspended")).seen.includes("vanished"), "but only to them");
  r = await act("login", { email: hana.email, password: "wrong-pass-123", next: "" }, new Jar());
  check(!/suspend/i.test(r.error) && Boolean(r.error), "a wrong password reveals nothing", r.error);
  const viaG = await viaGoogle("/api/auth/google", { email: hana.email });
  check(viaG.location === "/login?error=suspended" && !viaG.jar.c.jsia_session, "nor does Google sign in", viaG.location);
  check((await page(`/d/${hana.handle}`)).status === 404 && (await page(`/invite/${invite}`)).seen.includes("Invite not valid"), "their page and invites stop working");
  const inv = await page(`/invoices/${invoice}`, hanasClient.jar);
  check(inv.status === 200 && inv.seen.includes("Check with them before you pay"), "their client still sees the invoice, with a warning", inv.status);
  await act("postMessage", { project_id: hanaPid, body: "Are you there?" }, hanasClient.jar);
  await new Promise((ok) => setTimeout(ok, 400));
  check(n("SELECT COUNT(*) n FROM messages WHERE project_id = ?", hanaPid) === 1 && mails(hana.email) === hanaMails, "and can write, but no project emails go to a suspended account", mails(hana.email) - hanaMails);
  await act("requestPasswordReset", { email: hana.email }, new Jar());
  check((await settled(() => mails(hana.email), hanaMails + 1)) === hanaMails + 1, "but a password reset still arrives", mails(hana.email) - hanaMails);
  await act("signUp", { name: "Hana Again", email: hana.email, password: "Another-pass-123", terms: "on" }, new Jar());
  check((await settled(() => mails(hana.email), hanaMails + 2)) === hanaMails + 2, "and so does the note that the address already has an account", mails(hana.email) - hanaMails);
  suspend(hana, null);
  back2 = await signIn(hana.email);
  check(back2.to === "/studio" && (await page(`/d/${hana.handle}`)).status === 200, "restoring gives it all back", back2.to || back2.error);

  /* ================================================================ */
  section("Notices and discarding");
  const notice = (who: { id: number }, kind: string, over: { sent?: number; cancelled?: number } = {}) =>
    exec("INSERT INTO account_notices (user_id, kind, reason, created_at, sent_at, cancelled_at) VALUES (?, ?, 'Because of X.', ?, ?, ?)", who.id, kind, Date.now(), over.sent ?? null, over.cancelled ?? null);
  const ivy = user("Ivy Noticed", true);
  suspend(ivy, "Because of X.");
  notice(ivy, "suspended");
  notice(ivy, "page_hidden", { cancelled: 1 });
  const { sendNotices } = await import("../src/lib/notices");
  await Promise.all([sendNotices(), sendNotices()]);
  await sendNotices();
  check(mails(ivy.email) === 1 && lastMail(ivy.email).includes("Because of X.") && lastMail(ivy.email).includes("justshipitanon-support@"), "a suspended person is emailed the reason once, cancelled notices never", mails(ivy.email));
  exec("UPDATE reports SET closed_at = ? WHERE user_id = ?", Date.now() - 366 * DAY, gus.id);
  exec("UPDATE reports SET created_at = ? WHERE user_id = ?", Date.now() - 400 * DAY, spammer.id);
  await dailyReports();
  check(reportsOf(gus) === 0 && reportsOf(spammer) === 1, "reports closed over a year ago are deleted, open ones kept");

  const jo = user("Jo Undecided", false);
  await brief(jo.jar, { handle: finn.handle });
  const mine = () => n("SELECT COUNT(*) n FROM request_drafts WHERE user_id = ?", jo.id);
  const visitor = new Jar();
  await brief(visitor, { handle: finn.handle });
  const all1 = unsentNow();
  await act("discardDraft", {}, visitor, { plain: true });
  check(Boolean(ACTION.discardDraft) && unsentNow() === all1 - 1 && mine() === 1 && !visitor.c.jsia_draft, "a visitor can discard their brief, and nobody else's", `${unsentNow()} of ${all1}`);
  check(/Discard/.test((await page("/request", jo.jar)).seen) && /Discard/.test((await page("/portal", jo.jar)).seen), "both pages that mention an unsent brief offer it");
  await act("discardDraft", {}, new Jar(jo.jar.c.jsia_session), { plain: true });
  check(mine() === 0 && !(await page("/portal", jo.jar)).seen.includes("isn't sent yet"), "a client can too, from any device");

  /* ================================================================ */
  section("The developer list");
  check((await page("/developers")).status === 404, "it doesn't exist while switched off");
  for (const p of ["/", "/signup", "/login", `/d/${finn.handle}`]) {
    const { text, status } = await page(p);
    check(status === 200 && !/\/developers|\/signup\/client/.test(text), `and ${p} doesn't mention it`);
  }
  await stopServer();
  await start({ ...ENV, DIRECTORY_ENABLED: "1" });
  exec("UPDATE developer_profiles SET public = 0");
  const base = Date.now();
  const listed = async (name: string, over: Record<string, string>, since: number) => {
    const d = user(name, true);
    const saved = await save(d, over);
    if (!saved.message) check(false, `${name} is listed`, saved.error);
    exec("UPDATE developer_profiles SET public_since = ? WHERE user_id = ?", base + since, d.id);
    return d;
  };
  await listed("Older Olive", { handle: "l-olive", headline: "Shops and carts", skills: "Rust" }, 1);
  await listed("Booked Bruno", { handle: "l-bruno", taking: "" }, 3);
  await listed("Newer Nadia", { handle: "l-nadia", headline: "Does 100%_everything" }, 2);
  const hal = await listed("Hidden Hal", { handle: "l-hal", public: "" }, 4);
  const former = await listed("Former Fay", { handle: "l-fay" }, 5);
  exec("UPDATE users SET is_developer = 0 WHERE id = ?", former.id);
  const order = (seen: string) => ["Newer Nadia", "Older Olive", "Booked Bruno", "Hidden Hal", "Former Fay"].filter((x) => seen.includes(x)).sort((a, b) => seen.indexOf(a) - seen.indexOf(b)).join();
  const list = await page("/developers");
  check(order(list.seen) === "Newer Nadia,Older Olive,Booked Bruno", "switched on, it shows public profiles: taking projects first, then newest", order(list.seen) || list.status);
  check(!/@requests\.test/.test(list.text) && !list.text.includes(hal.email), "without email addresses");
  check(/href="\/developers"/.test((await page("/")).text) && /href="\/signup\/client"/.test((await page("/signup")).text), "the site's menu links to it, and sign-up to the client page");
  for (const [q, want] of [["olive", "Older Olive"], ["carts", "Older Olive"], ["rust", "Older Olive"], ["100%_e", "Newer Nadia"], ["%", "Newer Nadia"], ["_", "Newer Nadia"], ["hidden", ""], ["' OR 1=1 --", ""]]) {
    const found = order((await page(`/developers?q=${encodeURIComponent(q)}`)).seen);
    check(found === want, `searching for ${q} finds ${want || "nobody"}`, found);
  }
  for (let i = 0; i < 19; i++) await listed(`Filler ${i}`, { handle: `l-fill-${i}` }, 100 + i);
  const [one1, two, far] = await Promise.all(["", "?page=2", "?page=99"].map((x) => page(`/developers${x}`)));
  check((one1.text.match(/href="\/d\/l-/g) ?? []).length === 20 && order(two.seen) === "Older Olive,Booked Bruno" && /of 22/.test(two.seen), "it shows 20 a page, and page 2 has the rest", order(two.seen));
  check(far.status === 200 && far.seen.includes("There's no page 99"), "a page past the end says so");

  /* ================================================================ */
  section("Email volume");
  await stopServer();
  // Emails through a stand-in for Brevo, sent by the same code the site uses.
  let delivered = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.brevo.com/")) return realFetch(url, init);
    delivered++;
    return new Response("{}", { status: 201 });
  };
  Object.assign(process.env, { BREVO_API_KEY: "k", BREVO_SENDER: "site@requests.test", OPERATOR_EMAIL: "operator@requests.test" });
  const { EMAIL_WARN_AT, volumeWarningDue } = await import("../src/lib/email-volume");
  const { sendEmail } = await import("../src/lib/email");
  const fill = (count: number, status: string, age: number) => {
    exec("DELETE FROM emails");
    exec("DELETE FROM rate_limits");
    for (let i = 0; i < count; i++) exec("INSERT INTO emails (to_email, subject, body_text, body_html, status, created_at) VALUES ('x@requests.test', 's', '', '', ?, ?)", status, Date.now() - age);
  };
  fill(EMAIL_WARN_AT - 1, "sent", 1000);
  check(EMAIL_WARN_AT === 200 && !(await volumeWarningDue()), "199 emails in a day is no reason to warn");
  exec("UPDATE emails SET created_at = created_at - 1");
  await sendEmail({ to: "y@requests.test", subject: "The 200th", text: "t", html: "<p>t</p>" });
  check(delivered === 2 && mails("operator@requests.test") === 1 && /300/.test(lastMail("operator@requests.test")), "the 200th tells the operator, with the limit", `${delivered} ${mails("operator@requests.test")}`);
  await Promise.all([1, 2, 3].map((k) => sendEmail({ to: "y@requests.test", subject: `More ${k}`, text: "t", html: "<p>t</p>" })));
  check(mails("operator@requests.test") === 1 && !(await volumeWarningDue()), "once a day at most", mails("operator@requests.test"));
  check(await volumeWarningDue(Date.now() + DAY + 1000) === false, "and not the next day if it was quiet since");
  for (const [what, status, age] of [["old", "sent", 25 * 60 * 60_000], ["failed", "failed", 0], ["undelivered", "logged", 0]] as const) {
    fill(EMAIL_WARN_AT, status, age);
    check(!(await volumeWarningDue()), `${what} emails don't count`);
  }
  globalThis.fetch = realFetch;

  await stopServer();
  db.close();
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
    console.error(serverLog.slice(-3000));
  })
  .finally(async () => {
    await stopServer();
    fakeGoogle.close();
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(failures ? `\n\x1b[31m${failures} check(s) failed\x1b[0m` : "\n\x1b[32mAll checks passed\x1b[0m");
    process.exit(failures ? 1 : 0);
  });
