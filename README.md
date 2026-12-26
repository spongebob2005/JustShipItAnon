<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-on-dark.svg">
    <img src="public/brand/logo.svg" alt="JustShipItAnon" width="420">
  </picture>
</p>

<p align="center">
  <strong>Ship the build. Get the approval. Get paid.</strong><br>
  A client portal for freelance developers: projects, deliverables, reviews, messages and invoices in one place.
</p>

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white">
  <img alt="TypeScript 5" src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white">
  <img alt="Zod 4" src="https://img.shields.io/badge/Zod-4-3E67B1?style=for-the-badge&logo=zod&logoColor=white">
</p>

<p align="center">
  <img alt="Node.js 22.13+" src="https://img.shields.io/badge/Node.js-22.13%2B-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="SQLite or Turso" src="https://img.shields.io/badge/SQLite_or_Turso-003B57?style=for-the-badge&logo=sqlite&logoColor=white">
  <img alt="Email: Brevo, Gmail or Resend" src="https://img.shields.io/badge/Email-Brevo_%7C_Gmail_%7C_Resend-000000?style=for-the-badge">
</p>

---

https://github.com/user-attachments/assets/9a20a678-3c80-4242-821a-7cff3bae263f

## Where it stands

| | |
|---|---|
| **Live** | <https://justshipitanon.sameeranshinde.me>, on Vercel (functions in Mumbai, `bom1`) with a Turso database |
| **Who it's for** | Any freelance developer signs up, brings in clients by email invite or from their own shareable page, and runs their projects here |
| **Plans** | Free (2 active projects) and Pro ($9 a month: unlimited projects, invoice reminders, templates, own invoice colour, CSV). Pro is on sale through Dodo Payments, with a 14-day refund; clients are always free |
| **Sign-in** | Email and password or Google, with optional two-step sign-in through an authenticator app |
| **Email** | Sent through Brevo's free plan, with a weekly check that keeps the key alive and warns before it expires |
| **Getting paid** | Each developer adds their own payment link (Stripe, PayPal, Razorpay, Wise…) and the invoice shows it. Client payments never pass through the site |
| **Built, not switched on** | The searchable developer list. Developer pages work now through their own links |
| **Checked** | Security policy, break-in attempts, load and the database upgrade all run from `npm` scripts (see [Scripts](#scripts)); the main ones run on every push, and production only updates when they pass |

<details>
<summary>Launch video (from the earlier studio version)</summary>

https://github.com/user-attachments/assets/ac423560-6f08-435c-8681-2bd919dfb9bf
</details>

## Routes

| Part | Where | What it does |
|---|---|---|
| **Home page** | `/` | For freelance developers: what the portal does, how getting paid works, and a sign-up button |
| **Sign-up** | `/signup` | Email and password (confirmed by an emailed link before the account exists), or "Continue with Google" |
| **Client sign-up** | `/signup/client` | The same for clients. They can also sign up while sending a project request |
| **Developer pages** | `/d/<handle>` | A developer's public page (off until they switch it on): headline, skills, past work, starting price, a **Request a project** button and a **Report this page** link |
| **Requests** | `/studio/requests` | Accepting a request makes its sender a client and its brief a project. Unanswered ones close after 14 days |
| **Developer list** | `/developers` | A searchable list of public pages. A 404 unless `DIRECTORY_ENABLED=1` |
| **Pricing and policies** | `/`, `/refunds`, `/terms`, `/privacy` | Free and Pro side by side on the home page, plus the refund policy, terms and privacy pages |
| **Studio** | `/studio` | A developer's own projects, clients, invites and invoices. Developers never see each other's work |
| **Client portal** | `/portal` | Each project drawn as a delivery route of milestones, plus what needs the client now: deliverables to review and invoices to pay |
| **Invites** | `/invite/…` | A client joins from their developer's emailed invite: a new account, or an existing one signed in with the invited email |
| **Invoices** | `/invoices/[id]` | Printable, with the developer as the sender and their own payment link and notes |
| **Account** | `/account` | Profile, password, two-step sign-in, Google, invoice details, and the switch to turn a client account into a developer one |
| **Light and dark themes** | every page | Follows the device, or pick one with the theme switch. Every page fits phones from 320 px wide |

One account can be both: a developer who is also someone else's client, or has sent a request, gets a switch between **Studio** and **Portal**.

## Running locally

Requires Node.js 22.13 or newer. The local database is Node's built-in `node:sqlite`, so there is no database server and no native module to compile.

```bash
npm install
npm run dev    # http://localhost:3000
```

The first query creates `data/justshipitanon.db`. Nothing is seeded: no accounts, no sample data. Every setting is optional in development (see [Configuration](#configuration)); with no email provider set, outgoing email is printed to the terminal, including confirmation and invite links.

## Architecture

A single Next.js App Router application. Pages are Server Components that query the database directly, writes go through Server Actions, and route handlers exist only for the Google OAuth flow, the Dodo webhook, the CSV export and the scheduled jobs. There is no ORM, no separate API and no external queue or cache.

| Layer | Implementation |
|---|---|
| **Request entry** | `src/proxy.ts` generates a 128-bit nonce and the Content-Security-Policy for each page request. Static headers come from `next.config.ts` |
| **Rendering** | Per request. `cacheComponents` is off because almost every page depends on the session cookie |
| **Authentication** | `requireUser()` in `src/lib/auth.ts`, called by signed-in pages and again by every server action that needs an account. The session lookup is memoised per request with React `cache()` |
| **Authorization** | Ownership checks in `src/lib/queries.ts` (`ownedProject`, `ownedProjectOf`, `projectFor`). A row that belongs to someone else gives a 404, the same as a missing one |
| **Database** | `src/lib/db.ts` exposes `all`, `get`, `run` and `tx` over two backends: `node:sqlite` (WAL, foreign keys on) and Turso through the fetch-based `@libsql/client/web` |
| **Transactions** | `tx()` carries its connection in `AsyncLocalStorage`, so queries at any depth join the open transaction. Local transactions use `BEGIN IMMEDIATE` and are queued in process |
| **Email** | Messages triggered by user actions are queued with Next.js `after()` and sent once the response has finished |
| **Scheduled work** | Two private Vercel Schedules functions: `daily` (10:00 IST) and `brevo-keepalive` (Mondays, 09:00 IST) |

The `daily` job expires unanswered requests, sends account notices and report summaries, re-syncs subscriptions whose billing period has passed, then sends invoice reminders. The order matters: the sync runs first so reminders only go out for developers still on Pro.

### Data model

Plain SQL, defined in `src/lib/db.ts`. Timestamps are Unix milliseconds, and money is stored as integer cents.

| Area | Tables |
|---|---|
| **Accounts** | `users`, `sessions`, `trusted_devices`, `login_challenges`, `email_tokens`, `pending_signups`, `contact_confirmations` |
| **Work** | `projects`, `milestones`, `deliverables`, `messages`, `invoices`, `activity`, `project_templates` |
| **Relationships** | `developer_clients` (many to many), `invites` |
| **Public pages and requests** | `developer_profiles`, `profile_handles`, `request_drafts`, `project_requests` |
| **Moderation** | `reports`, `account_notices` |
| **Billing** | `subscriptions` |
| **Operations** | `emails`, `rate_limits`, `id_high_water`, `app_settings`; `leads` remains from the studio version |

- **One account type.** `users.is_developer` turns on the studio side, so one account can be a developer and someone else's client.
- **Migrations run on the first query of each server process.** The schema is idempotent, missing columns are added from an ordered list, and the column changes and data upgrades share one write transaction, so two instances starting together can't both migrate.
- **Ids are never reused.** Invoices use `AUTOINCREMENT`; projects use a high-water mark kept by a delete trigger. An old link or invoice number can't point at a different record.

### Consistency under concurrency

Serverless instances share no memory, so races are settled in the database rather than with in-process locks:

- **State changes are conditional updates.** Accepting a request runs `UPDATE ... WHERE status = 'waiting' AND expires_at > ?` and continues only if a row changed. Email tokens, request expiry and invoice reminders are claimed the same way.
- **Acceptance is atomic.** The status change, the client link and the new project share one transaction. If the Free limit is reached, all of it rolls back and the request stays open.
- **Uniqueness is enforced by partial indexes:** one waiting request per client, and one open report per reporter and target.
- **Rate limits count before they decide.** Each counter is a single `INSERT ... ON CONFLICT ... RETURNING`, so a parallel burst can't read a stale count.

### Billing

- **Dodo is the source of truth.** A `subscription.*` event only identifies the subscription; its state is then fetched from the API. Replayed, late and out-of-order events converge on the same result, and a `synced_at` guard stops an older read from overwriting a newer one.
- **Webhook signatures are verified against the raw body** before parsing. A failed sync throws, so Dodo retries.
- **Checkout metadata is signed.** The account id carries an HMAC-SHA256 signature, because Dodo's public payment links let a buyer set metadata.
- **Entitlement** is derived in `src/lib/plans.ts`. `active` and `past_due` both count as Pro, and developers from before plans launched keep unlimited projects.

## Project lifecycle

```
 Invite  ──┐
           ├──▶ Project ──▶ Deliverable ──▶ Review ──▶ Invoice ──▶ Paid
 Request ──┘    milestones  v1, v2…         approve /  payment     marked by
                                            changes    link        developer
```

- **Entry:** an invite is single-use, bound to one email address and valid for 7 days. A request comes from a developer's page and expires after 14 days.
- **Deliverables are versioned by title:** shipping the same title again creates the next version.
- **Requesting changes** stores the client's note and also posts it to the message thread.
- **Payment happens off the platform.** The invoice shows the developer's own link, and the developer marks it paid.
- **Every step** is written to the `activity` table and triggers the emails listed under [Email](#email).

## Configuration

Settings live in `.env.local` in the project root (git-ignored; start from `.env.example`). **Everything is optional in development:** without keys, Google sign-in is off and emails are printed in the terminal instead of sent.

| Variable | Needed for | Notes |
|---|---|---|
| `APP_URL` | **production (required)** | Public address, e.g. `https://justshipitanon.sameeranshinde.me`. Used for links in emails and Google sign-in |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Vercel / serverless | Use a Turso database instead of a local file. Required on Vercel, where the server refuses to start without it |
| `DATABASE_PATH` | production, own server | SQLite file location when not using Turso. Default `data/justshipitanon.db`; point it at a persistent disk |
| `TRUSTED_PROXY_HOPS` | production, behind a proxy | How many reverse proxies sit in front of the app (usually `1`). Turns on per-IP rate limits. Leave unset if the app faces the internet directly, since the IP header could then be faked |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | Shows "Continue with Google" on the sign-in and sign-up pages |
| `CURRENCY` | optional | Invoice currency, default `USD` |
| `BREVO_API_KEY`, `BREVO_SENDER` | email | Sends through Brevo's free plan, no domain needed. `BREVO_SENDER` is an address verified in Brevo |
| `BREVO_KEY_EXPIRES` | optional | The key's expiry date (`YYYY-MM-DD`). From a month before, `OPERATOR_EMAIL` gets a weekly reminder |
| `GMAIL_ADDRESS`, `GMAIL_APP_PASSWORD` | email | A Gmail account to send from, with an app password (needs 2-Step Verification). Used instead of Brevo when both are set |
| `RESEND_API_KEY`, `EMAIL_FROM` | email | Sends through Resend instead (needs a verified domain). Used instead of the others when set |
| `OPERATOR_EMAIL` | optional | Whoever runs the site (comma-separated). Gets site-upkeep warnings only, such as an expiring email key, a day close to Brevo's email limit, or a reported page or request; otherwise never anything about a developer's clients |
| `DIRECTORY_ENABLED` | optional | `1` shows the public developer list at `/developers` |
| `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PRO_PRODUCT_ID` | paid plans | Sell the Pro plan through Dodo Payments. Plans stay off until all three are set and, in production, `DODO_PAYMENTS_ENVIRONMENT=live_mode`. The Dodo product's price must match `PRO_PRICE` in `src/lib/plans.ts`, and a discount with the code in `src/lib/offer.ts` must exist in Dodo while that offer runs |
| `PLANS_ALLOW_TEST_MODE` | staging only | `1` runs plans against Dodo's test mode. Never on the real site: test cards would buy Pro |
| `DODO_PAYMENTS_PRODUCT_ID` | older invoices only | Lets the webhook finish card payments started before those were removed; leave it unset on a new install |

## Integrations

### Google sign-in

OpenID Connect, authorization code flow with PKCE (S256), a one-time `state` and a `nonce`. Scopes are `openid email profile`, and the redirect URI is `{APP_URL}/api/auth/google/callback`.

- **The sign-in page never creates accounts.** It matches the linked Google `sub` first, then the Google-verified email.
- **The sign-up pages can create one** (a developer's on `/signup`, a client's on `/signup/client` and when sending a request), once the terms box is ticked. If the email already belongs to a client signing up as a developer, they're signed in and offered the developer side instead.
- **A signed-in user can link a Google account under another email** from `/account`; the account's email is told. Changing or resetting the password unlinks it.
- **Accounts with two-step sign-in don't use Google**, since it would skip the code.

### Email

With several providers configured, the first in this order is used. Every message is also recorded in the `emails` table.

| Provider | Transport | Constraints |
|---|---|---|
| **Resend** | HTTP API | Needs a verified domain |
| **Gmail** | SMTP through `nodemailer`, app password | About 500 a day |
| **Brevo** | HTTP API | 300 a day on the free plan. Keys unused for 90 days are disabled, hence the weekly `brevo-keepalive` job. **Authorized IPs** blocking must be off for API keys, because Vercel's addresses change |
| **None** | Database only | `npm run dev` also prints each message to the terminal |

| Event | Client gets | Developer gets |
|---|---|---|
| Invite sent | The invite link | |
| Project request sent | | The brief; replies go to the client |
| Request accepted, declined or unanswered for 14 days | The answer | |
| Page taken down, account suspended, or either restored | The reason, if it's theirs | The reason, if it's theirs |
| Deliverable shipped | "Ready for review" | |
| Client approves or requests changes | | Their decision and note |
| New message | Yes, if the developer wrote it | Yes, if the client wrote it |
| Invoice sent | A link to the invoice | |
| Invoice marked paid | Receipt | |

Account emails (sign-up and contact-email confirmations, password resets, "your invoice details changed", "Google sign-in was connected") go to the account's own sign-in email. Emails are sent after the page responds, so clicks never wait on the provider.

## Deployment

| | Vercel | Own server |
|---|---|---|
| **Database** | Turso (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`); the server refuses to start without it | SQLite file on a persistent disk (`DATABASE_PATH`), or Turso |
| **Region** | `bom1` in `vercel.json`, the same region as the database. Every query is a network round trip, so the two must stay together | Any |
| **Scheduled jobs** | Vercel Schedules, declared in `vercel.json` | Not available: those functions can only be invoked by Vercel's scheduler |
| **Backups** | Turso point-in-time restore | Copying the file is up to the operator |

Requirements in production:

- `APP_URL` must be set. Requests are refused without it, rather than trusting the spoofable `Host` header. It is also read at build time, where an `https://` value switches HSTS on.
- `TRUSTED_PROXY_HOPS` must match the number of reverse proxies (usually `1`), or per-IP limits stay off. The startup log warns while it's unset.
- One email provider is needed, or nobody can confirm a sign-up.
- `npm run security:check -- <url>` verifies the headers, CSP nonces and sign-in redirects of a deployment.

**Upgrading from the studio version.** A database from the single-studio version converts itself once, on the first start: the studio login becomes a developer account that owns every existing project and client, existing accounts count as confirmed, and clients on a studio-issued temporary password are signed out and must set their own through a reset link. `npm run upgrade:check` runs this against generated databases.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Run the production build (needs `APP_URL`) |
| `npm run lint` | ESLint |
| `npm run security:check` | Checks the security policy, then a running app's headers, CSP nonces and sign-in redirects. Defaults to `http://localhost:3000`; pass a URL to check a deployment, or `--offline`. Exits non-zero on any failure |
| `npm run security:attack` | Builds the app, starts it on a throwaway database with a stand-in for Google, and tries to break in: one developer reaching another's projects, clients and invoices by any id, client-only and developer-only actions from the wrong side, invite and sign-up abuse, names that pass for the site, forged requests, script injection, password-guess bursts, two-step codes. Never touches your data, a deployed site or Google. Exits non-zero on any failure |
| `npm run plans:check` | Builds the app and runs Free and Pro end to end on a throwaway database with a stand-in for Dodo: the project limit under parallel requests, upgrading, forged and late webhooks, Pro features, reminders, and Pro ending. Then checks nothing about plans shows while they're off |
| `npm run requests:check` | Builds the app and runs developer pages, project requests and client sign-up end to end on a throwaway database: who can see and answer what, parallel accepts and sends, the Free limit, expiry, the developer list on and off, reports, hidden pages, suspended accounts and the daily email warning |
| `npm run stress` | Builds the app, seeds 5 developers with 30 clients on a throwaway database, and measures pages and actions under rising load, floods the sign-in, message and sign-up forms, sends oversized requests and watches memory |
| `npm run upgrade:check` | Upgrades made-up databases from the studio version and from before developer pages, and checks every row survives, once |

Every push to `main` and every pull request runs `.github/workflows/checks.yml` on GitHub: `npm audit` of the shipped packages, lint, the type check, `security:attack`, `plans:check`, `requests:check` and `upgrade:check`. None of them needs a secret. Vercel's **Deployment Checks** (Settings → Build and Deployment) require the `checks` job for production, so a push that fails it is built but never goes live; the previous deployment keeps serving. **Force Promote** on the deployment page overrides that. Renaming the job means selecting it again there.

## Project structure

```
src/
├── content/site.ts              all home-page copy and FAQ
├── proxy.ts                     per-request CSP nonce
├── instrumentation.ts           startup checks (APP_URL, Turso on Vercel, proxy setup, email setup)
├── app/
│   ├── (site)/                  home page, developer pages (d/), developer list, terms, privacy and refunds
│   ├── request/                 checking and sending a project request
│   ├── signup/  login/          sign-up (email or Google) and the one sign-in page
│   ├── verify/  forgot/  reset/ email confirmation and password reset
│   ├── invite/[token]/          accepting a developer's invite
│   ├── contact/                 confirming a new contact email for invoices
│   ├── studio/                  a developer's projects, requests, clients, invoices and profile
│   ├── portal/                  client portal
│   ├── account/                 profile, password, two-step, Google, invoice details, developer side
│   ├── invoices/[id]/           printable invoice with the developer's payment link
│   ├── actions/                 server actions (each re-checks sign-in and ownership)
│   └── api/
│       ├── auth/google/         Google sign-in start and callback
│       ├── payments/webhook/    Dodo webhook: Pro subscriptions and older card payments
│       └── schedules/           daily job and weekly Brevo key keep-alive (private Vercel schedules)
├── components/                  UI, including the project page and the milestone route
└── lib/
    ├── db.ts                    Turso or local SQLite, schema, migrations, studio-version upgrade
    ├── auth.ts                  sessions, requireUser(), trusted devices
    ├── password.ts              scrypt hashing
    ├── totp.ts                  authenticator-app codes for two-step sign-in
    ├── google.ts                Google sign-in (OpenID Connect with PKCE)
    ├── security.ts              CSP and security headers
    ├── rate-limit.ts            database-backed limits for every form that can be abused
    ├── names.ts                 keeps names from passing for the site
    ├── queries.ts               reads, paging and per-developer, per-client access checks
    ├── invites.ts  tokens.ts    invite links and single-use tokens
    ├── plans.ts subscriptions.ts  Free and Pro: limits, and Pro's status from Dodo
    ├── reminders.ts            invoice reminders (Pro)
    ├── dates.ts                which typed dates are accepted
    ├── profiles.ts requests.ts developer pages and project requests
    ├── reports.ts notices.ts   reports, and emails about hidden or suspended accounts
    ├── notify.ts                who gets emailed for each event
    └── email.ts                 email template, Brevo / Gmail / Resend senders
scripts/                         security-check, security-attack, plans-check, requests-check, stress-test, upgrade-check
.github/workflows/checks.yml     the checks run on every push (required before production goes live)
public/brand/                    logo and mark (SVG)
```

## Security

All policy lives in `src/lib/security.ts`, and `npm run security:check` verifies it. `npm run security:attack` tries to break each rule below.

**Accounts and sign-in**

- No built-in accounts or default passwords. An email sign-up only becomes an account once the link sent to that address is used, so nobody can hold an address they don't own.
- Passwords are hashed with scrypt (N=16384, r=8, p=1, 16-byte salt), at most 4 at a time with a queue of 32, off the main thread, so a sign-in flood can't slow pages down. Older bcrypt hashes still work and are upgraded at the next sign-in.
- Session tokens are 256-bit random values, stored as SHA-256 hashes and kept in `httpOnly`, `SameSite=Lax` cookies for 30 days. Changing a password signs out every other device.
- Any account can require a code from an authenticator app (two-step sign-in).
- Google sign-in uses the authorization-code flow with PKCE and a one-time `state` and `nonce`, and checks the ID token's issuer, audience and expiry. A Google-only account sets its first password through an emailed link, never with just a session.
- Unknown emails and Google-only accounts take as long to fail a password check as real ones, so timing doesn't reveal which accounts exist.

**Developers, clients and invites**

- Every server action re-checks who's signed in and whether they own the data. Another developer's project, milestone, deliverable or invoice returns 404, whatever id is tried.
- Invites work once, for 7 days, and only for the invited email. A developer can't set or reset a client's password.
- A project request is seen only by its sender and its developer, and is accepted once, however many clicks race. A hidden developer page looks the same as one that doesn't exist, and an old handle is never given to someone else.
- Anyone can report a developer page, and a developer can report a request sent to them. A report never hides anything by itself. A page that's been taken down can't be brought back by its owner, and a suspended account can't sign in by any route, while its clients keep their projects and invoices.
- A developer's invoice details change only with their current password, and their sign-in email is told. A new contact email is used only after its inbox confirms it.
- Names can't pass for the site: "JustShipIt Anon", lookalike letters from other scripts, digits and symbols for letters, and accents are all refused, so an email or invoice can't pretend to come from JustShipItAnon.

**The browser**

- A strict Content-Security-Policy with a fresh nonce on every request: injected `<script>` tags and `onclick=` handlers don't run, pages can't be framed, and forms only post to the app.
- Payment links must be `https://` with no username or password in them, and open in a new tab with a note that the developer, not the site, set them up.
- Hardening headers on every response: `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS when `APP_URL` is `https://`.
- Anything a user types is escaped before it goes into an email.

**Abuse limits**

- 8 failed sign-ins per account (or 30 per IP) lock out for 15 minutes, and so do 8 wrong "current password" guesses.
- Browsers you've signed in from before keep their own failed-sign-in count, so someone guessing your password elsewhere can't lock you out.
- Sign-ups: 5 per IP and 3 per email address an hour. Invites: 30 a day per developer and 3 a day per address. Password resets and confirmation links are capped too, so no form can be used to flood an inbox. Project requests: 5 a day per client and 3 a month to the same developer; unsent briefs are capped per IP. Reports: 5 an hour per IP, one open report per person and page, and at most 10 emails about them a day. Project messages are capped, and so are the emails they trigger.
- Per-IP limits need `TRUSTED_PROXY_HOPS`; the rest always apply. Counters are kept in the database (keys hashed), so they hold across every server instance on serverless hosts.

**Data**

- A local database file is readable by its owner only, and text fields have length limits.
- Dates have to exist and fall between 2000 and 2099, and a project request can't ask for a day that has passed.

## Performance

`npm run stress` runs one Node process on a local file with 5 developers and 30 clients. In the latest run it served about 250 signed-in page loads, 390 public page loads or 270 message posts a second, with no errors at 200 simultaneous visitors, and the per-user limits held exactly under load. Lists are paginated with search, and long project threads show the latest 100 messages with "show older". With Turso every query is a network round trip, so create the database in the region closest to your Vercel functions.

## Tech stack

- **Next.js 16** (App Router, Server Actions) and **React 19**
- **TypeScript**, **Tailwind CSS 4** and **Zod**
- **SQLite**: Node's built-in `node:sqlite` for a local file, or **Turso** through `@libsql/client`
- **Brevo**, **Gmail** or **Resend** for email, **Google** for optional sign-in
- **Vercel** hosting with **Vercel Schedules**: a daily job and a weekly email key check
- **Dodo Payments** for the Pro plan

## License

**This is not an open source project.** The code is public to read, but you may not use, copy, modify, host or share it without written permission. All rights reserved; see [LICENSE.md](LICENSE.md).
