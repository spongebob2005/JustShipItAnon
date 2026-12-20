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
  check(notToday.join() === "1,3,5", "next-up items are never marked as working today", `not-today steps: ${notToday.join() || "none"}`);

  const others = otherEmails(copy + replyMailto());
  check(others.length === 0, "only one email address in the copy", others.join(", "));

  const payClaim = (copy + JSON.stringify(pitch.worksToday)).match(/through us|dodo|online payment/i);
  check(!payClaim, "copy never implies we take payments for developers", payClaim?.[0]);
  check(/not open to other developers yet/i.test(pitch.worksTodayLabel), "works-today list says developers can't use it yet", pitch.worksTodayLabel);
  check(pitch.buildingNext.every((b) => !pitch.worksToday.includes(b)), "nothing is listed as both working today and being built");

  const withImage = pitch.loop.flatMap((s, i) => (s.image ? [i + 1] : []));
  check(
    withImage.join() === "2,4" &&
      pitch.loop.every((s) => !s.image || (s.image.width > 0 && s.image.height > 0 && s.image.alt.length >= 20)),
    "every image has width, height and alt",
    `steps with images: ${withImage.join() || "none"}`,
  );
}

/* ------------------------------------------------------------ live checks */

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const metaContent = (html: string, attr: string, key: string) =>
  html.match(new RegExp(`<meta[^>]*${attr}="${key}"[^>]*content="([^"]*)"`))?.[1] ??
  html.match(new RegExp(`<meta[^>]*content="([^"]*)"[^>]*${attr}="${key}"`))?.[1];
/** The page as a reader sees it: tags, attributes and scripts removed. */
const visibleText = (html: string) =>
  html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');

async function live() {
  section(`Pitch page (${base})`);
  const res = await fetch(`${base}/for-developers`, { redirect: "manual" });
  check(res.status === 200, "page answers 200", String(res.status));
  const html = await res.text();
  const text = visibleText(html);

  check(/noindex/.test(metaContent(html, "name", "robots") ?? "") && /nofollow/.test(metaContent(html, "name", "robots") ?? ""), "page is noindex", metaContent(html, "name", "robots") ?? "no robots meta");
  check(metaContent(html, "property", "og:title") === pitch.metaTitle, "og:title is the developer headline", metaContent(html, "property", "og:title") ?? "none");
  check(html.includes(`href="${escapeHtml(replyMailto())}"`), "reply button uses the mailto");
  check(text.includes(site.email), "reply address is visible as text");
  check(pitch.questions.every((q) => text.includes(q)), "all three questions are on the page");
  const others = otherEmails(html);
  check(others.length === 0, "no other email address in the HTML", others.join(", "));
  check(!/Start a project/.test(html), "studio header isn't shown");

  for (const img of pitch.loop.flatMap((s) => (s.image ? [s.image] : []))) {
    const r = await fetch(base + img.src);
    check(r.ok && r.headers.get("content-type") === "image/png", `screenshot loads: ${img.src}`, `${r.status} ${r.headers.get("content-type")}`);
  }

  const home = await (await fetch(`${base}/`)).text();
  check(!home.includes("/for-developers"), "homepage doesn't link the page");
}

(offline ? Promise.resolve() : live())
  .catch((e) => fail(`live checks crashed: ${e instanceof Error ? e.message : e}`))
  .finally(() => {
    console.log(failures ? `\n\x1b[31m${failures} failed\x1b[0m` : "\n\x1b[32mall passed\x1b[0m");
    process.exit(failures ? 1 : 0);
  });
