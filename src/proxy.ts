import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce, servesHttps } from "@/lib/security";

/**
 * Runs before every page render: issues a one-time nonce and a strict Content-Security-Policy.
 * Next.js reads the nonce from the request's CSP header and stamps it on its own <script> tags,
 * so only scripts this server rendered for this request can run.
 * Static headers that never change (HSTS, nosniff, …) live in next.config.ts instead.
 */
export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp({ nonce, dev: process.env.NODE_ENV === "development", https: servesHttps() });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce); // for any <Script nonce={…}> a page adds later
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: skip API routes, build assets, and files from /public (anything with an extension).
      source: "/((?!api/|_next/static|_next/image|favicon.ico|.*\\.[a-z0-9]+$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
