import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Off on purpose: almost every page reads the session cookie and SQLite per request.
  cacheComponents: false,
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
