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
import { handleError } from "../src/lib/profiles";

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
const googleNext: GoogleWho = { sub: "g-0", email: "nobody@requests.test", name: "Nobody", email_verified: true };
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
/** Calls a (prevState, formData) server action as the browser does; `plain` for (formData) actions. */
async function act(name: string, fields: Record<string, string | number>, jar = new Jar(), o: { ip?: string; plain?: boolean } = {}): Promise<Reply> {
  if (!ACTION[name]) return { status: 0, text: "", redirect: "", error: `no action called ${name}`, message: "" };
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(`_1_${k}`, String(v));
  fd.append("0", JSON.stringify(o.plain ? ["$K1"] : [{}, "$K1"]));
  const res = await fetch(`${BASE}/login`, {
    method: "POST", redirect: "manual", body: fd,
    headers: { "Next-Action": ACTION[name], Accept: "text/x-component", Origin: BASE, Cookie: jar.header(), "x-forwarded-for": o.ip ?? randomIp() },
  });
  jar.take(res);
  const text = await res.text();
  const str = (key: string) => {
    const m = text.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`));
    return m ? (JSON.parse(`"${m[1]}"`) as string) : "";
  };
  return { status: res.status, text, redirect: (res.headers.get("x-action-redirect") ?? "").split(";")[0], error: str("error"), message: str("message") };
}
async function page(p: string, jar = new Jar()) {
  const res = await fetch(BASE + p, { redirect: "manual", headers: { Cookie: jar.header() } });
  jar.take(res);
  const text = await res.text();
  // What a person sees: no scripts, styles or tags.
  const seen = text.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  return { status: res.status, location: (res.headers.get("location") ?? "").replace(BASE, ""), text, seen };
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
  r = await save(plainClient, { handle: "client-one" });
  check(Boolean(ACTION.saveProfile) && !r.message && (await page("/d/client-one")).status === 404, "a client account has no profile");
  check((await page("/studio/profile", asha.jar)).seen.includes("it will appear in the developer list when that opens"), "the switch says what it makes public");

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
