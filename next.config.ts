import type { NextConfig } from "next";
import { securityHeaders, servesHttps } from "./src/lib/security";

const nextConfig: NextConfig = {
  // Off on purpose: almost every page reads the session cookie and SQLite per request.
  cacheComponents: false,
  // Don't advertise the framework.
  poweredByHeader: false,
  // Hide the Next.js dev badge (bottom-left). Compile and runtime errors still show.
  devIndicators: false,
  // Hardening headers on every response. The per-request CSP is set in src/proxy.ts.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders({ https: servesHttps() }) }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
