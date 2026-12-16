/** Runs once when the server starts. Refuses to serve in production when a setting would make it unsafe. */
export function register() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (!process.env.APP_URL?.trim()) {
    throw new Error(
      "APP_URL must be set in production (e.g. https://portal.yourstudio.com). " +
        "Links in emails and payment return URLs are built from it; without it they'd come from the request's Host header, which anyone can spoof.",
    );
  }

  // Serverless hosts have no lasting disk: a local SQLite file there would be wiped at random,
  // taking clients, projects and invoices with it.
  if (process.env.VERCEL && !process.env.TURSO_DATABASE_URL?.trim()) {
    throw new Error(
      "On Vercel the database must be Turso: set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. " +
        "A local SQLite file there lives on a temporary disk and would lose every client, project and invoice.",
    );
  }

  // Payments on, but against Dodo's test environment: a client could "pay" a real invoice with a
  // test card and it would be marked paid with no money received. Opt in explicitly for staging.
  const paymentsOn = Boolean(process.env.DODO_PAYMENTS_API_KEY && process.env.DODO_PAYMENTS_PRODUCT_ID);
  const live = process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode";
  if (paymentsOn && !live && process.env.DODO_PAYMENTS_ALLOW_TEST_MODE !== "1") {
    throw new Error(
      "Online payments are set up in Dodo test mode on a production server, so test cards would mark real invoices paid. " +
        "Set DODO_PAYMENTS_ENVIRONMENT=live_mode with live keys, or DODO_PAYMENTS_ALLOW_TEST_MODE=1 if this is a staging server.",
    );
  }

  // Half a Gmail setup silently falls back to outbox mode; say so instead of leaving clients without email.
  if (Boolean(process.env.GMAIL_ADDRESS?.trim()) !== Boolean(process.env.GMAIL_APP_PASSWORD?.trim())) {
    console.warn("[email] Only one of GMAIL_ADDRESS and GMAIL_APP_PASSWORD is set, so no email is sent (outbox mode). Set both.");
  }

  if (Boolean(process.env.BREVO_API_KEY?.trim()) !== Boolean(process.env.BREVO_SENDER?.trim())) {
    console.warn("[email] Only one of BREVO_API_KEY and BREVO_SENDER is set, so Brevo isn't used. Set both.");
  }

  if (process.env.ADMIN_PASSWORD) {
    console.warn(
      "[security] ADMIN_PASSWORD is still set. It's only used to create the studio login on an empty database, and that " +
        "password must be changed at first sign-in. Once you've signed in and chosen your own, delete ADMIN_PASSWORD from the host's settings.",
    );
  }

  if (!process.env.TRUSTED_PROXY_HOPS) {
    console.warn(
      "[security] TRUSTED_PROXY_HOPS is not set, so visitor IPs are treated as unknown and per-IP rate limits are off " +
        "(per-account and per-email limits still apply). Behind a reverse proxy, set it to the number of proxies, usually 1.",
    );
  }
}
