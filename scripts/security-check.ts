/**
 * Frontend security check.
 *
 *   npm run security:check                          # policy unit checks + live checks on http://localhost:3000
 *   npm run security:check -- https://portal.you.com # live checks on another deployment
 *   npm run security:check -- --offline              # policy unit checks only
 *
 * Exits non-zero if anything fails, so it can gate a deploy or run in CI.
 */
import { buildCsp, createNonce, safeRedirectPath, securityHeaders } from "../src/lib/security";
import { base32Decode, base32Encode, newTotpSecret, totpCode, verifyTotp } from "../src/lib/totp";

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const base = (args.find((a) => !a.startsWith("--")) ?? process.env.CHECK_URL ?? "http://localhost:3000").replace(/\/+$/, "");

let failures = 0;
const pass = (msg: string) => console.log(`  \x1b[32m✓\x1b[0m ${msg}`);
const fail = (msg: string) => {
  failures++;
  console.log(`  \x1b[31m✗ ${msg}\x1b[0m`);
};
const check = (ok: boolean, msg: string, detail = "") => (ok ? pass(msg) : fail(detail ? `${msg} (${detail})` : msg));
const section = (title: string) => console.log(`\n\x1b[1m${title}\x1b[0m`);

/* ------------------------------------------------------------ policy unit checks */

section("Login redirects (?next=) stay on this site");
const HOME = "/home";
for (const [input, expected] of [
  ["/portal/projects/3", "/portal/projects/3"],
  ["/admin?tab=leads#top", "/admin?tab=leads#top"],
  ["", HOME],
  ["//evil.com", HOME],
  ["/\\evil.com", HOME],
  ["/\\/evil.com", HOME],
  ["https://evil.com", HOME],
  ["javascript:alert(1)", HOME],
  ["/%2F%2Fevil.com", HOME],
  ["/%5Cevil.com", HOME],
  ["/\tevil", HOME],
  ["/ok\r\nSet-Cookie: x=1", HOME],
  ["evil.com", HOME],
] as const) {
  const got = safeRedirectPath(input, HOME);
  check(got === expected, `${JSON.stringify(input)} → ${JSON.stringify(expected)}`, `got ${JSON.stringify(got)}`);
}
check(safeRedirectPath(["/admin"], HOME) === HOME, "non-string values fall back");

section("Authenticator-app codes (RFC 6238)");
{
  // RFC 6238 appendix B: SHA-1 key "12345678901234567890"; the 8-digit codes end in these 6 digits.
  const rfc = base32Encode(Buffer.from("12345678901234567890"));
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"]] as const) {
    check(totpCode(rfc, Math.floor(seconds / 30)) === code, `T=${seconds} → ${code}`, `got ${totpCode(rfc, Math.floor(seconds / 30))}`);
  }
  const secret = newTotpSecret();
  check(base32Decode(secret).length === 20 && base32Encode(base32Decode(secret)) === secret, "secrets are 160 bits and round-trip");
  const now = 1_700_000_000_000;
  const step = Math.floor(now / 30_000);
  check(verifyTotp(secret, totpCode(secret, step), null, now) === step, "the current code is accepted");
  check(verifyTotp(secret, totpCode(secret, step - 1), null, now) === step - 1, "the previous code is accepted (clock drift)");
  check(verifyTotp(secret, totpCode(secret, step - 2), null, now) === null, "a code two steps old is refused");
  check(verifyTotp(secret, totpCode(secret, step), step, now) === null, "a code can't be used twice");
  check(verifyTotp(secret, "12345", null, now) === null && verifyTotp(secret, "abcdef", null, now) === null, "malformed codes are refused");
}

section("Content-Security-Policy builder");
const nonce = createNonce();
check(createNonce() !== nonce, "nonces are unique per call");
check(/^[A-Za-z0-9+/]{22}==$/.test(nonce), "nonce is 128 bits of base64");
const prod = buildCsp({ nonce, dev: false, https: true });
const dev = buildCsp({ nonce, dev: true, https: false });
const scriptSrc = (csp: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src ")) ?? "";
check(scriptSrc(prod).includes(`'nonce-${nonce}'`), "production script-src requires the nonce");
check(!/unsafe-(inline|eval)/.test(scriptSrc(prod)), "production script-src has no 'unsafe-inline' / 'unsafe-eval'");
check(scriptSrc(dev).includes("'unsafe-eval'"), "development allows eval (React debug stacks only)");
for (const d of ["object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"]) {
  check(prod.includes(d), `has ${d}`);
}
check(prod.includes("upgrade-insecure-requests") && !dev.includes("upgrade-insecure-requests"), "upgrade-insecure-requests only over HTTPS");
check(
  securityHeaders({ https: true }).some((h) => h.key === "Strict-Transport-Security") &&
    !securityHeaders({ https: false }).some((h) => h.key === "Strict-Transport-Security"),
  "HSTS only over HTTPS",
);

/* ------------------------------------------------------------ live checks */

async function live() {
  section(`Live responses from ${base}`);
  try {
    await fetch(base, { method: "HEAD", signal: AbortSignal.timeout(5000) });
  } catch {
    fail(`could not reach ${base}. Start the app (npm run dev or npm start) or pass --offline`);
    return;
  }

  const https = base.startsWith("https://");
  const required = ["x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy", "cross-origin-opener-policy"];
  if (https) required.push("strict-transport-security");

  const seenNonces = new Set<string>();
  for (const path of ["/", "/signup", "/login"]) {
    const res = await fetch(base + path, { redirect: "manual" });
    const html = await res.text();
    const csp = res.headers.get("content-security-policy") ?? "";
    const n = csp.match(/'nonce-([^']+)'/)?.[1];
    console.log(`  ${path}`);
    check(res.status === 200, `    responds 200`, `got ${res.status}`);
    check(Boolean(n), `    sends a nonce-based CSP`);
    check(!/unsafe-inline/.test(scriptSrc(csp)), `    script-src blocks inline scripts`);
    if (n) seenNonces.add(n);
    for (const h of required) check(res.headers.has(h), `    ${h}`);
    check(!res.headers.has("x-powered-by"), `    no X-Powered-By`);

    const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
    const missing = scripts.filter((tag) => !n || !tag.includes(`nonce="${n}"`));
    check(scripts.length > 0 && missing.length === 0, `    all ${scripts.length} <script> tags carry the nonce`, missing[0]?.slice(0, 120));
  }
  check(seenNonces.size === 3, "every response gets a fresh nonce");

  section("Login page ignores off-site ?next=");
  // Look at the form's hidden field: the page URL itself (query included) is echoed in Next's router data.
  const nextField = async (value: string) => {
    const html = await (await fetch(`${base}/login?next=${encodeURIComponent(value)}`)).text();
    return html.match(/<input[^>]*name="next"[^>]*value="([^"]*)"/)?.[1];
  };
  check((await nextField("/portal")) === "/portal", "/portal is kept");
  for (const evil of ["//evil.example", "/\\evil.example", "https://evil.example"]) {
    const got = await nextField(evil);
    check(got === "", `${evil} is dropped`, `form posts next=${JSON.stringify(got)}`);
  }

  section("Static files");
  const asset = await fetch(`${base}/brand/logo.svg`);
  check(asset.headers.get("x-content-type-options") === "nosniff", "/brand/logo.svg has nosniff");
  check(asset.headers.get("x-frame-options") === "DENY", "/brand/logo.svg can't be framed");
}

(offline ? Promise.resolve() : live()).then(() => {
  console.log(failures ? `\n\x1b[31m${failures} check(s) failed.\x1b[0m` : "\n\x1b[32mAll security checks passed.\x1b[0m");
  process.exit(failures ? 1 : 0);
});
