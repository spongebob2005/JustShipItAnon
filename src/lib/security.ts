/**
 * Browser-facing security policy, in one place.
 *
 * Pure functions with no Next.js imports, so proxy.ts, next.config.ts and scripts/security-check.ts
 * can all share them (and the check script can test them without a running server).
 */

/** True when the public URL is HTTPS, so HSTS and upgrade-insecure-requests are safe to send. */
export const servesHttps = (appUrl = process.env.APP_URL) => /^https:\/\//i.test(appUrl?.trim() ?? "");

/**
 * Strict, nonce-based Content-Security-Policy.
 * - Scripts: only those carrying this request's nonce (Next.js adds it to its own scripts), plus what
 *   they load ('strict-dynamic'). Injected <script> tags and inline handlers (onclick=…) never run.
 * - Styles: stylesheets from us; `style=""` attributes stay allowed (progress bars, animation delays,
 *   and email previews on the Outbox use them). They can't run code.
 * - Nothing may frame us (clickjacking), forms only go to us (browsers check their redirects too, so
 *   "Continue with Google" is a link, not a form), no plugins,
 *   no <base> hijacking.
 */
export function buildCsp({ nonce, dev, https }: { nonce: string; dev: boolean; https: boolean }) {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // React needs eval in development only, to rebuild server error stacks in the browser.
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    // The dev overlay injects <style> tags without a nonce; production styles are files or nonce'd.
    "style-src": ["'self'", dev ? "'unsafe-inline'" : `'nonce-${nonce}'`],
    "style-src-attr": ["'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'"],
    "frame-src": ["'self'"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const policy = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (https) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

/** A fresh, unguessable nonce per request (128 bits, base64). Works in Node and edge runtimes. */
export function createNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/** Headers sent on every response, pages, API routes and static files alike. */
export function securityHeaders({ https }: { https: boolean }) {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=(), interest-cohort=()",
    },
    ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
  ];
}

/**
 * Only same-site paths are allowed as a post-login redirect (`?next=`); anything else returns `fallback`.
 * Blocks "//evil.com", "/\evil.com" (browsers treat \ as /), "https://evil.com", "javascript:…",
 * and paths with control characters or encoded slashes that a browser could re-read as another host.
 */
export function safeRedirectPath(next: unknown, fallback: string): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 2048) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
  if (/^\/%(2f|5c)/i.test(next)) return fallback;
  try {
    const base = "http://same-origin.invalid";
    const url = new URL(next, base);
    if (url.origin !== base) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

/** Only plain https links: no javascript:, data: or http: links on pages people trust. */
export function isHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}
