/**
 * Free and Pro plans, end to end: starts the production build with a throwaway database and a stand-in
 * for Dodo Payments, then checks the Free limit, upgrading, webhooks (forged, replayed, out of order),
 * the Pro features and what happens when Pro ends. Then once more with plans off, as the live site is
 * until Dodo is in live mode.
 *
 *   npm run plans:check
 *
 * Never touches data/, Turso or Dodo. Exits non-zero if anything fails.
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
const PORT = Number(process.env.PLANS_PORT ?? 3195);
const BASE = `http://localhost:${PORT}`;
const DODO = `http://localhost:${PORT + 1}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "jsia-plans-"));
const DB_PATH = path.join(TMP, "plans.db");
const WEBHOOK_KEY = `whsec_${Buffer.from("plans-check-webhook-secret-00000").toString("base64")}`;
const PRO = "pdt_pro_check";
const PW = "Plans-pass-123";
const DAY = 86_400_000;

/* ---------- stand-in Dodo ---------- */
type Sub = { subscription_id: string; product_id: string; status: string; metadata: Record<string, string>; next_billing_date: string; cancel_at_next_billing_date: boolean; created_at: string; customer: { customer_id: string; email: string; name: string } };
const subs = new Map<string, Sub>();
let lastCheckout: { metadata?: Record<string, string>; product_cart?: { product_id: string }[]; customer?: Record<string, string>; return_url?: string; discount_codes?: string[]; feature_flags?: { allow_discount_code?: boolean } } = {};
let dodoDown = false;
let codeMissing = false;
const fakeDodo = http
  .createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    const send = (code: number, o: object) => (res.writeHead(code, { "content-type": "application/json" }), res.end(JSON.stringify(o)));
    if (dodoDown) return send(400, { code: "DOWN", message: "down" });
    const url = req.url ?? "";
    if (req.method === "POST" && url === "/checkouts") {
      lastCheckout = JSON.parse(body);
      if (codeMissing && lastCheckout.discount_codes) return send(404, { code: "NOT_FOUND", message: "Discount code 'X' doesn't exist" });
      return send(200, { session_id: "cks_1", checkout_url: "https://checkout.dodo.test/cks_1" });
    }
    if (req.method === "POST" && /^\/customers\/[^/]+\/customer-portal\/session/.test(url)) return send(200, { link: `https://portal.dodo.test/${url.split("/")[2]}` });
    const sub = subs.get(url.match(/^\/subscriptions\/([^/?]+)/)?.[1] ?? "");
    return sub ? send(200, sub) : send(404, { code: "NOT_FOUND", message: "no such subscription" });
  })
  .listen(PORT + 1);
const sign = (userId: number) => crypto.createHmac("sha256", WEBHOOK_KEY).update(`pro-account:${userId}`).digest("hex");
const makeSub = (id: string, userId: number, over: Partial<Sub> = {}) => {
  subs.set(id, {
    subscription_id: id, product_id: PRO, status: "active", metadata: { user_id: String(userId), user_sig: sign(userId) }, cancel_at_next_billing_date: false,
    next_billing_date: new Date(Date.now() + 30 * DAY).toISOString(), created_at: new Date().toISOString(),
    customer: { customer_id: `cus_${userId}`, email: "x@plans.test", name: "X" }, ...over,
  });
};
/** A webhook as Dodo signs it. The body claims `status`, which the app must not simply believe. */
async function webhook(type: string, id: string, status: string, secret = WEBHOOK_KEY) {
  const msgId = `msg_${crypto.randomUUID()}`;
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ business_id: "b", type, timestamp: new Date().toISOString(), data: { payload_type: "Subscription", ...(subs.get(id) ?? { subscription_id: id }), status } });
  const sig = crypto.createHmac("sha256", Buffer.from(secret.replace("whsec_", ""), "base64")).update(`${msgId}.${ts}.${body}`).digest("base64");
  return (await fetch(`${BASE}/api/payments/webhook`, { method: "POST", body, headers: { "content-type": "application/json", "webhook-id": msgId, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` } })).status;
}

/* ---------- tiny browser ---------- */
const manifest = path.join(ROOT, ".next/server/server-reference-manifest.json");
if (!fs.existsSync(manifest)) throw new Error("No production build found. Run `npm run plans:check`, which builds first.");
const ACTION: Record<string, string> = Object.fromEntries(
  Object.entries(JSON.parse(fs.readFileSync(manifest, "utf8")).node as Record<string, { exportedName: string }>).map(([id, v]) => [v.exportedName, id]),
);
async function act(name: string, fields: Record<string, string | number>, cookie: string, state = false) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(`_1_${k}`, String(v));
  fd.append("0", JSON.stringify(state ? [{}, "$K1"] : ["$K1"]));
  const res = await fetch(`${BASE}/account`, { method: "POST", redirect: "manual", body: fd, headers: { "Next-Action": ACTION[name], Accept: "text/x-component", Origin: BASE, Cookie: cookie } });
  const text = await res.text();
  return { status: res.status, text, redirect: res.headers.get("x-action-redirect") ?? "", error: text.match(/"error":"([^"]+)"/)?.[1] ?? "" };
}
async function page(p: string, cookie = "") {
  const res = await fetch(BASE + p, { redirect: "manual", headers: { Cookie: cookie } });
  return { status: res.status, location: res.headers.get("location") ?? "", type: res.headers.get("content-type") ?? "", text: await res.text() };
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
  ...process.env, NODE_ENV: "production", APP_URL: BASE, DATABASE_PATH: DB_PATH, TURSO_DATABASE_URL: "", TURSO_AUTH_TOKEN: "",
  RESEND_API_KEY: "", BREVO_API_KEY: "", BREVO_SENDER: "", GMAIL_ADDRESS: "", GMAIL_APP_PASSWORD: "", GOOGLE_CLIENT_ID: "", OPERATOR_EMAIL: "operator@plans.test",
  DODO_PAYMENTS_API_KEY: "test", DODO_PAYMENTS_WEBHOOK_KEY: WEBHOOK_KEY, DODO_PAYMENTS_BASE_URL: DODO, DODO_PRO_PRODUCT_ID: PRO,
  DODO_PAYMENTS_PRODUCT_ID: "", DODO_PAYMENTS_ENVIRONMENT: "", DODO_PAYMENTS_ALLOW_TEST_MODE: "1", PLANS_ALLOW_TEST_MODE: "1",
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

async function main() {
  await start(ENV);
  // Only after this: the database module reads its path from here, and must never open the real one.
  Object.assign(process.env, ENV);
  const { liveOffer, OFFER, offerInTerms } = await import("../src/lib/offer");
  await page("/portal", "jsia_session=nobody"); // the first query creates the tables
  const db = new DatabaseSync(DB_PATH, { timeout: 10_000 });
  const one = (sql: string, ...p: (string | number)[]) => db.prepare(sql).get(...p) as Record<string, string | number | null> | undefined;
  const n = (sql: string, ...p: (string | number)[]) => Number(one(sql, ...p)?.n);
  const hash = await hashPassword(PW);
  const user = (name: string, developer: boolean, since: number | null) => {
    const id = Number(db.prepare("INSERT INTO users (email, name, password_hash, role, created_at, is_developer, developer_since, email_verified_at) VALUES (?, ?, ?, 'client', ?, ?, ?, ?)")
      .run(`${name.toLowerCase()}@plans.test`, name, hash, Date.now(), developer ? 1 : 0, since, Date.now()).lastInsertRowid);
    const token = crypto.randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(crypto.createHash("sha256").update(token).digest("hex"), id, Date.now() + DAY);
    return { id, cookie: `jsia_session=${token}` };
  };
  const later = Date.now() + 1000 * DAY; // clearly after launch
  const early = user("Early", true, null);
  const free = user("Free", true, later);
  const other = user("Other", true, later);
  const client = user("Client", false, null);
  for (const d of [early, free, other]) db.prepare("INSERT INTO developer_clients VALUES (?, ?, ?)").run(d.id, client.id, Date.now());
  const create = (who: typeof free, name: string, status = "building") => act("createProject", { name, client_id: client.id, status, milestones: "One\nTwo" }, who.cookie);
  const active = (who: typeof free) => n("SELECT COUNT(*) n FROM projects WHERE developer_id = ? AND status IN ('intake','building','review')", who.id);
  const isPro = async (who: typeof free) => (await page("/account", who.cookie)).text.includes(">PRO<");

  section("Free plan: 2 active projects");
  await Promise.all(Array.from({ length: 8 }, (_, i) => create(free, `Burst ${i}`)));
  check(active(free) === 2, "8 projects created at once leave exactly 2 active", active(free));
  check((await create(free, "Third")).redirect.includes("limit=1") && active(free) === 2, "a third is turned away with a notice");
  await create(free, "Parked", "paused");
  const parked = Number(one("SELECT id FROM projects WHERE name = 'Parked'")?.id);
  check(parked > 0, "an on-hold project can still be made");
  const setStatus = (who: typeof free, id: number, status: string) => act("updateProject", { id, name: "Renamed", client_id: client.id, status }, who.cookie);
  await setStatus(free, parked, "building");
  check(one("SELECT status FROM projects WHERE id = ?", parked)?.status === "paused", "it can't be reopened at the limit");
  const first = Number(one("SELECT id FROM projects WHERE developer_id = ? AND status = 'building'", free.id)?.id);
  await setStatus(free, first, "review");
  check(one("SELECT status FROM projects WHERE id = ?", first)?.status === "review", "an active project can still move between stages");
  await setStatus(free, first, "shipped");
  await setStatus(free, parked, "building");
  check(one("SELECT status FROM projects WHERE id = ?", parked)?.status === "building", "shipping one makes room to reopen another");
  const atLimitPage = (await page("/studio/projects/new", free.cookie)).text;
  check(atLimitPage.includes("upgrade to Pro") && !atLimitPage.includes('value="building"'), "at the limit, New project says so and offers only on hold and shipped");
  for (let i = 0; i < 4; i++) await create(early, `Early ${i}`);
  check(active(early) === 4, "a developer from before paid plans has no limit", active(early));
  check(!(await isPro(early)), "…but isn't on Pro");

  section("Dates");
  const dates = () => JSON.stringify([one("SELECT start_date, due_date FROM projects WHERE id = ?", parked), n("SELECT COUNT(*) n FROM milestones WHERE title = 'Dated'"), n("SELECT COUNT(*) n FROM invoices WHERE title = 'Dated'")]);
  const dated = async (date: string) => {
    await act("updateProject", { id: parked, name: "Renamed", client_id: client.id, status: "building", start_date: date, due_date: date }, free.cookie);
    await act("addMilestone", { project_id: parked, title: "Dated", due_date: date }, free.cookie);
    await act("createInvoice", { project_id: parked, title: "Dated", amount: "1", due_date: date }, free.cookie);
  };
  const noDates = dates();
  for (const bad of ["0229-02-13", "2027-13-45", "2027-02-30", "9999-01-01"]) {
    await dated(bad);
    check(dates() === noDates, `${bad} is refused on projects, milestones and invoices`, dates());
  }
  await dated("2024-02-29");
  check(dates() === '[{"start_date":"2024-02-29","due_date":"2024-02-29"},1,1]', "a past date is fine there: work and invoices can be entered late", dates());
  db.prepare("DELETE FROM invoices WHERE title = 'Dated'").run();
  db.prepare("DELETE FROM milestones WHERE title = 'Dated'").run();

  section("Pro features need Pro");
  check((await page("/studio/invoices/export", free.cookie)).status === 307, "the CSV download is refused");
  check(/Pro/.test((await act("updateProSettings", { reminders: "on" }, free.cookie, true)).error), "reminders and colour are refused");
  check(/Pro/.test((await act("saveTemplate", { project_id: first, name: "T" }, free.cookie, true)).error), "templates are refused");
  check((await act("startProCheckout", {}, client.cookie, true)).redirect.includes("/portal"), "a client can't start a checkout");

  section("Upgrading, with the Christmas offer until it ends");
  const go = await act("startProCheckout", {}, free.cookie, true);
  check(go.redirect.includes("https://checkout.dodo.test/"), "Upgrade opens Dodo's checkout", go.redirect || go.error || go.status);
  check(lastCheckout.metadata?.user_id === String(free.id) && lastCheckout.product_cart?.[0].product_id === PRO, "for the Pro product and this account", JSON.stringify(lastCheckout));
  const onOffer = liveOffer() !== null; // the server runs on today's date, so these hold during the offer and after it
  const usesOffer = () => lastCheckout.discount_codes?.[0] === OFFER.code;
  check(usesOffer() === onOffer && lastCheckout.feature_flags?.allow_discount_code === false, `the discount is ${onOffer ? "applied for them" : "gone, as the offer is over"}`, JSON.stringify(lastCheckout));
  check((await page("/account", free.cookie)).text.includes(OFFER.price) === onOffer, `Account ${onOffer ? "shows" : "no longer shows"} the offer price`);
  if (onOffer) {
    codeMissing = true;
    const refused = await act("startProCheckout", {}, free.cookie, true);
    check(/discount/.test(refused.error) && !refused.redirect, "if Dodo refuses the discount, they aren't sent on to pay full price", refused.redirect || refused.error);
    codeMissing = false;
  }
  makeSub("sub_free", free.id);
  check((await webhook("subscription.active", "sub_free", "active", `whsec_${Buffer.from("not-the-secret").toString("base64")}`)) === 400 && !(await isPro(free)), "a forged webhook is refused");
  await page("/account?plan=done&subscription_id=sub_free", other.cookie);
  check(!(await isPro(other)) && !(await isPro(free)), "someone else's subscription id on the return page does nothing");
  makeSub("sub_cheap", other.id, { product_id: "pdt_something_else" });
  await webhook("subscription.active", "sub_cheap", "active");
  check(!(await isPro(other)), "a subscription to another product doesn't give Pro");
  makeSub("sub_link", other.id, { metadata: { user_id: String(other.id), user_sig: sign(free.id) } });
  await webhook("subscription.active", "sub_link", "active");
  check(n("SELECT COUNT(*) n FROM subscriptions WHERE user_id = ?", other.id) === 0, "a payment link naming an account we didn't sign for is ignored");
  makeSub("sub_wait", other.id, { status: "pending" });
  await webhook("subscription.active", "sub_wait", "active");
  check(!(await isPro(other)), "an event claiming 'active' isn't believed when Dodo says 'pending'");
  check((await webhook("subscription.active", "sub_unknown", "active")) === 200, "an unknown subscription is ignored, not an error");
  dodoDown = true;
  check((await webhook("subscription.active", "sub_free", "active")) >= 500, "if Dodo can't be asked, the webhook fails so Dodo retries it");
  check(/didn't open/.test((await act("startProCheckout", {}, free.cookie, true)).error.replace("’", "'")), "a checkout that won't open gives a note, not a crash");
  dodoDown = false;
  const back = (await page("/account?plan=done&subscription_id=sub_free", free.cookie)).text;
  check(back.includes("on Pro. Thank you"), "back from checkout, the developer is on Pro without waiting for the webhook");
  check((await webhook("subscription.active", "sub_free", "active")) === 200 && n("SELECT COUNT(*) n FROM subscriptions WHERE user_id = ?", free.id) === 1, "the webhook for it changes nothing more");
  check(/already on Pro/.test((await act("startProCheckout", {}, free.cookie, true)).error), "they can't buy it again");
  check((await act("openBillingPortal", {}, free.cookie, true)).redirect.includes(`https://portal.dodo.test/cus_${free.id}`), "Manage opens their own Dodo page");
  check(/no subscription/.test((await act("openBillingPortal", {}, early.cookie, true)).error), "without a subscription there's nothing to open");
  makeSub("sub_twice", free.id);
  await webhook("subscription.active", "sub_twice", "active");
  await webhook("subscription.active", "sub_twice", "active");
  check(n("SELECT COUNT(*) n FROM emails WHERE to_email = 'operator@plans.test' AND subject LIKE 'Refund needed%'") === 1, "paying twice tells the operator, once");
  makeSub("sub_twice", free.id, { status: "cancelled" });
  await webhook("subscription.cancelled", "sub_twice", "cancelled");

  section("What Pro does");
  for (let i = 0; i < 3; i++) await create(free, `Pro ${i}`);
  check(active(free) === 5, "no project limit", active(free));
  await act("saveTemplate", { project_id: parked, name: "Landing <b>page</b>" }, free.cookie, true);
  const tpl = one("SELECT * FROM project_templates WHERE developer_id = ?", free.id);
  check(tpl?.milestones === "One\nTwo", "a template keeps the milestones", JSON.stringify(tpl));
  check((await page(`/studio/projects/new?template=${tpl?.id}`, free.cookie)).text.includes("One\nTwo</textarea>"), "and fills in a new project");
  check((await act("saveTemplate", { project_id: parked, name: "Stolen" }, other.cookie, true)).status === 404 || n("SELECT COUNT(*) n FROM project_templates WHERE name = 'Stolen'") === 0, "another developer can't make one from this project");
  await act("deleteTemplate", { id: Number(tpl?.id) }, other.cookie);
  check(n("SELECT COUNT(*) n FROM project_templates") === 1, "or delete it");

  await act("createInvoice", { project_id: parked, title: '=HYPERLINK("https://evil.test");=1+1', amount: "500", send: "on" }, free.cookie);
  const inv = Number(one("SELECT id FROM invoices WHERE project_id = ?", parked)?.id);
  db.prepare("UPDATE users SET payment_link = 'https://pay.test/x' WHERE id = ?").run(free.id);
  await act("updateProSettings", { use_accent: "on", accent_color: "#ffff00", reminders: "on" }, free.cookie, true);
  const branded = (await page(`/invoices/${inv}`, client.cookie)).text;
  check(branded.includes("#ffff00") && !branded.includes("Sent via"), "invoices use their colour and drop our name");
  check(branded.includes("color:#000000"), "with dark text on a light colour");
  check(/Pick a colour/.test((await act("updateProSettings", { use_accent: "on", accent_color: "red;background:url(//evil.test)" }, free.cookie, true)).error), "anything but a colour is refused");
  const csv = await page("/studio/invoices/export", free.cookie);
  check(csv.type.startsWith("text/csv") && csv.text.includes("500.00") && csv.text.includes(`"'=HYPERLINK(""https`) && csv.text.includes(`;'=1+1"`), "the CSV downloads, and a formula in a title stays text", csv.text);

  section("Reminders");
  const { sendInvoiceReminders } = await import("../src/lib/reminders");
  const reminders = () => n("SELECT COUNT(*) n FROM emails WHERE to_email = 'client@plans.test' AND subject LIKE 'Reminder:%'");
  const dueIn = (days: number) => db.prepare("UPDATE invoices SET due_date = ?, created_at = ? WHERE id = ?").run(new Date(Date.now() + days * DAY).toISOString().slice(0, 10), Date.now() - 60 * DAY, inv);
  dueIn(1);
  await sendInvoiceReminders();
  check(reminders() === 0, "none before the due date");
  await Promise.all([sendInvoiceReminders(Date.now() + DAY), sendInvoiceReminders(Date.now() + DAY)]);
  check(reminders() === 1, "one on the due date, even if two runs overlap", reminders());
  await sendInvoiceReminders(Date.now() + 2 * DAY);
  check(reminders() === 1, "none the day after");
  await sendInvoiceReminders(Date.now() + 41 * DAY);
  check(reminders() === 2, "weeks late sends one, not one per stage", reminders());
  await sendInvoiceReminders(Date.now() + 90 * DAY);
  check(reminders() === 2, "and then no more");
  db.prepare("UPDATE invoices SET reminder_stage = -1, status = 'paid' WHERE id = ?").run(inv);
  await sendInvoiceReminders(Date.now() + 5 * DAY);
  check(reminders() === 2, "none once it's paid");
  db.prepare("UPDATE invoices SET status = 'sent' WHERE id = ?").run(inv);

  section("When Pro ends");
  makeSub("sub_free", free.id, { status: "past_due" });
  await webhook("subscription.past_due", "sub_free", "past_due");
  check(await isPro(free), "a failed renewal keeps Pro while Dodo retries");
  makeSub("sub_free", free.id, { status: "cancelled" });
  await webhook("subscription.cancelled", "sub_free", "cancelled");
  await webhook("subscription.active", "sub_free", "active"); // an old event arriving late
  check(!(await isPro(free)), "cancelled ends Pro, and a late 'active' event doesn't bring it back");
  check(active(free) === 5 && n("SELECT COUNT(*) n FROM project_templates") === 1, "no project or template is touched");
  await act("startProCheckout", {}, free.cookie, true);
  check(!lastCheckout.discount_codes && !(await page("/account", free.cookie)).text.includes("Christmas"), "coming back, they pay the normal price: the offer is once per person");
  await setStatus(free, parked, "review");
  check(one("SELECT status FROM projects WHERE id = ?", parked)?.status === "review", "active projects keep working");
  check((await create(free, "One more")).redirect.includes("limit=1"), "but a new one has to wait");
  check((await page(`/invoices/${inv}`, client.cookie)).text.includes("Sent via"), "invoices show our name again");
  await sendInvoiceReminders(Date.now() + 5 * DAY);
  check(reminders() === 2, "reminders stop");

  makeSub("sub_free", free.id);
  await webhook("subscription.active", "sub_free", "active");
  const again = await isPro(free);
  makeSub("sub_free", free.id, { product_id: "pdt_something_else" });
  await webhook("subscription.plan_changed", "sub_free", "active");
  check(again && !(await isPro(free)), "moving a subscription to another product ends Pro");
  makeSub("sub_free", free.id);
  await webhook("subscription.active", "sub_free", "active");
  subs.delete("sub_free");
  await webhook("subscription.updated", "sub_free", "active");
  check(!(await isPro(free)), "and so does one Dodo no longer has");

  section("The public pages");
  const home = (await page("/")).text;
  check(home.includes('id="pricing"') && !home.includes("Opening soon") && !home.includes("Free while we"), "home shows pricing and no longer says it's all free");
  check(home.includes(OFFER.price) === onOffer && home.includes("$9"), `home ${onOffer ? "shows the offer next to" : "shows only"} the normal price`);
  check((await page("/terms")).text.includes(OFFER.price) === (offerInTerms() !== null) && (await page("/refunds")).text.includes(OFFER.price) === (offerInTerms() !== null), "terms and refunds give its conditions while anyone can be on it");
  check(liveOffer(OFFER.starts - 1) === null && liveOffer(OFFER.starts) !== null && liveOffer(OFFER.ends - 1) !== null && liveOffer(OFFER.ends) === null, "it starts and stops on its dates");
  check((await page("/terms")).text.includes("Dodo Payments") && (await page("/privacy")).text.includes("Dodo Payments"), "terms and privacy mention the paid plan");

  section("With Dodo in test mode, as on the live site now");
  await stopServer();
  await start({ ...ENV, PLANS_ALLOW_TEST_MODE: "" });
  makeSub("sub_test", other.id);
  await webhook("subscription.active", "sub_test", "active");
  await page("/account?plan=done&subscription_id=sub_test", other.cookie);
  check(n("SELECT COUNT(*) n FROM subscriptions WHERE subscription_id = 'sub_test'") === 0, "a test-card subscription is never recorded");
  for (let i = 0; i < 3; i++) await create(other, `Open ${i}`);
  check(active(other) === 3, "there's no project limit");
  const off = (await page("/")).text;
  check(off.includes('id="pricing"') && off.includes("Opening soon") && !off.includes("then upgrade") && off.includes("Free while we") && !off.includes(OFFER.price), "home shows the price, with Pro not on sale yet");
  const refunds = await page("/refunds");
  check(refunds.status === 200 && refunds.text.includes("within 14 days") && off.includes('href="/refunds"'), "the refund policy is public and linked");
  check(!(await page("/account", other.cookie)).text.includes('id="plan"'), "and neither does Account");
  check((await page("/terms")).text.includes("nothing you already use will start costing money"), "the terms are the current ones");
  check(/isn't available/.test((await act("startProCheckout", {}, other.cookie, true)).error.replace("’", "'")), "a hand-made upgrade request is refused");
  db.close();
}

main()
  .catch((e) => {
    failures++;
    console.error("\n\x1b[31mThe plans check crashed:\x1b[0m", e, serverLog.slice(-2000));
  })
  .finally(async () => {
    await stopServer();
    fakeDodo.close();
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(failures ? `\n\x1b[31m${failures} check(s) failed.\x1b[0m` : "\n\x1b[32mAll plan checks passed.\x1b[0m");
    process.exit(failures ? 1 : 0);
  });
