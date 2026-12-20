/**
 * Checks for the hidden developer pitch page (/for-developers).
 *
 *   npm run pitch:check                                    # copy checks + live checks on http://localhost:3123
 *   npm run pitch:check -- https://justshipitanon.vercel.app # live checks on another deployment
 *   npm run pitch:check -- --offline                       # copy checks only
 *
 * Exits non-zero if anything fails.
 */
import { pitch, replyMailto } from "../src/content/for-developers";
import { site } from "../src/content/site";

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const base = (args.find((a) => !a.startsWith("--")) ?? process.env.CHECK_URL ?? "http://localhost:3123").replace(/\/+$/, "");

let failures = 0;
const pass = (msg: string) => console.log(`  \x1b[32m✓\x1b[0m ${msg}`);
const fail = (msg: string) => {
  failures++;
  console.log(`  \x1b[31m✗ ${msg}\x1b[0m`);
};
const check = (ok: boolean, msg: string, detail = "") => (ok ? pass(msg) : fail(detail ? `${msg} (${detail})` : msg));
const section = (title: string) => console.log(`\n\x1b[1m${title}\x1b[0m`);

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const otherEmails = (text: string) => [...new Set(text.match(EMAIL) ?? [])].filter((e) => e !== site.email);

/* ------------------------------------------------------------ copy checks */

section("Pitch copy");
{
  const url = new URL(replyMailto());
  const body = url.searchParams.get("body") ?? "";
  check(
    url.protocol === "mailto:" &&
      decodeURIComponent(url.pathname) === site.email &&
      url.searchParams.get("subject") === pitch.replySubject &&
      pitch.questions.every((q) => body.includes(q)) &&
      body.includes(pitch.earlyAccess),
    "mailto round-trips subject and all three questions",
    replyMailto().slice(0, 120),
  );

  const copy = JSON.stringify(pitch);
  const price = copy.match(/\$|₹|€|£|\/mo\b|per month/i);
  check(!price, "no price in the copy", price?.[0]);
  const studio = copy.match(/\banon\b|white-label|sprint|care plan/i);
  check(!studio, "no studio words in the copy", studio?.[0]);

  check(pitch.loop.length === 5, "loop has five steps in order", `${pitch.loop.length} steps`);
  const notToday = pitch.loop.flatMap((s, i) => (s.today ? [] : [i + 1]));
  check(notToday.join() === "1,3", "next-up items are never marked as working today", `not-today steps: ${notToday.join() || "none"}`);

  const others = otherEmails(copy + replyMailto());
  check(others.length === 0, "only one email address in the copy", others.join(", "));
}

/* ------------------------------------------------------------ live checks */

async function live() {
  // Added with the page itself (plan Task 2).
}

(offline ? Promise.resolve() : live())
  .catch((e) => fail(`live checks crashed: ${e instanceof Error ? e.message : e}`))
  .finally(() => {
    console.log(failures ? `\n\x1b[31m${failures} failed\x1b[0m` : "\n\x1b[32mall passed\x1b[0m");
    process.exit(failures ? 1 : 0);
  });
