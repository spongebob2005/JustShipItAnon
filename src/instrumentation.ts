/** Runs once when the server starts. Refuse to serve in production without a fixed public URL. */
export function register() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.APP_URL?.trim()) {
    throw new Error(
      "APP_URL must be set in production (e.g. https://portal.yourstudio.com). " +
        "Links in emails and payment return URLs are built from it; without it they'd come from the request's Host header, which anyone can spoof.",
    );
  }
}
