<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-on-dark.svg">
    <img src="public/brand/logo.svg" alt="JustShipItAnon" width="420">
  </picture>
</p>

<p align="center">
  <strong>You brief it. We build it. We ship it.</strong><br>
  A white-label product studio in one Next.js app: marketing site, studio dashboard and client portal.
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
  <img alt="Payments: Dodo Payments" src="https://img.shields.io/badge/Payments-Dodo_Payments-ff4f00?style=for-the-badge">
  <img alt="Email: Brevo, Gmail or Resend" src="https://img.shields.io/badge/Email-Brevo_%7C_Gmail_%7C_Resend-000000?style=for-the-badge">
</p>

---

## Launch video

https://github.com/user-attachments/assets/ac423560-6f08-435c-8681-2bd919dfb9bf

## Where it stands

| | |
|---|---|
| **Live** | <https://justshipitanon.vercel.app>, on Vercel (functions in Mumbai, `bom1`) with a Turso database |
| **Sign-in** | Email and password, or Google for clients. The studio login supports two-step sign-in with an authenticator app |
| **Email** | Sent through Brevo's free plan, with a weekly check that keeps the key alive and warns before it expires |
| **Payments** | Dodo Payments in **test mode** while Dodo reviews the business. Live mode is a settings change, not a code change |
| **Checked** | Security policy, break-in attempts and load tests all run from `npm` scripts (see [Scripts](#scripts)); the main ones run on every push, and production only updates when they pass |
| **Next** | Testing whether freelance developers want the client portal as a tool of their own, before building it out |

## What's inside

| Part | Where | What it does |
|---|---|---|
| **Marketing site** | `/`, `/start` | Services, process, pricing, FAQ, and a brief form that drops straight into your lead inbox |
| **Studio dashboard** | `/admin` | Projects, clients, leads, invoices, and an outbox of every email the app sends |
| **Client portal** | `/portal` | Each project drawn as a delivery route of milestones, plus what needs the client now: deliverables to review and invoices to pay |
| **One sign-in page** | `/login` | Email and password, or Google. Clients land on their portal, the studio on its dashboard |
| **Online payments** | invoice pages | Clients pay through Dodo Payments, and paid invoices update themselves |
| **Email notifications** | automatic | Clients and the studio hear about every ship, review, message, invoice and payment |
| **Light and dark themes** | every page | Follows the device, or pick one with the theme switch. Every page fits phones from 320 px wide |
| **Friendly errors** | every page | Anything unexpected shows a plain "something went wrong" page with a way back, never a crash screen |

## Quick start

You need **Node.js 22.13 or newer**. Locally the app uses Node's built-in `node:sqlite`, so there's no database server and nothing native to compile. In production you can keep that file on a server's disk, or use [Turso](https://turso.tech) (hosted SQLite) to run on Vercel.

```bash
npm install
cp .env.example .env.local   # optional: every setting has a working default
npm run dev                  # http://localhost:3000
```

The first request creates the database (`data/justshipitanon.db`) with a single account: your studio login. There are no demo accounts or sample projects.

To sign in the first time:

1. Either set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env.local` **before** the first start, or open `data/initial-passwords.txt` for the one-time password.
2. Sign in at `/login`. With the one-time password, you're asked to choose your own straight away, and the file is deleted.
3. Add a client under **Clients**, then open a project for them. They get a temporary password to sign in with, or can use Google.

Delete the `data/` folder to start over from scratch.

## How a project flows

```
 Brief ──▶ Lead ──▶ Client ──▶ Project ──▶ Ship ──▶ Review ──▶ Invoice ──▶ Paid
 /start    inbox    account    milestones  v1, v2…  approve /   sent to     online or
                    + one-time                      request     portal      marked by
                    password                        changes                 the studio
```

1. A prospect sends a brief on `/start`, and it lands in **Leads**.
2. **Convert to client** creates their account and shows a temporary password to send them. They choose their own at first sign-in, or skip it by signing in with Google.
3. **Open a project** with milestones, dates and a budget. The milestones become the route the client sees.
4. **Ship a deliverable** (title, link, notes). Shipping the same title again creates a new version.
5. The client **approves**, or **requests changes** with a note that also goes into the message thread.
6. **Send an invoice.** Clients can pay it online, or print it and save it as a PDF.

Every step is recorded on the project's activity timeline and triggers the right email.

## Configuration

Settings live in `.env.local` in the project root (git-ignored; start from `.env.example`). **Everything is optional in development:** without keys, payments are hidden, Google sign-in is off, and emails go to the Outbox only.

| Variable | Needed for | Notes |
|---|---|---|
| `APP_URL` | **production (required)** | Public address, e.g. `https://portal.yourstudio.com`. Used for links in emails, payment return URLs and Google sign-in |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Vercel / serverless | Use a Turso database instead of a local file. Required on Vercel, where the server refuses to start without it |
| `DATABASE_PATH` | production, own server | SQLite file location when not using Turso. Default `data/justshipitanon.db`; point it at a persistent disk |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first run | Your studio login. With a local file and no password, a one-time one is written to `initial-passwords.txt` next to the database (owner-only, never to the log). With Turso, `ADMIN_PASSWORD` is required for the first start. Either way it's temporary: you choose your own at first sign-in, then delete `ADMIN_PASSWORD` from the host |
| `ADMIN_DISABLE_2FA` | emergency | Set to `1` only if you've lost the phone with your authenticator app: the studio login then skips the code step. Sign in, turn two-step off and on again in Account with the new phone, then delete the setting |
| `TRUSTED_PROXY_HOPS` | production, behind a proxy | How many reverse proxies sit in front of the app (usually `1`). Turns on per-IP rate limits. Leave unset if the app faces the internet directly, since the IP header could then be faked |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | Shows "Continue with Google" on the sign-in page |
| `CURRENCY` | optional | Invoice currency, default `USD` |
| `DODO_PAYMENTS_API_KEY` | payments | From the Dodo dashboard |
| `DODO_PAYMENTS_PRODUCT_ID` | payments | Your "pay what you want" product |
| `DODO_PAYMENTS_WEBHOOK_KEY` | payments | Webhook signing secret |
| `DODO_PAYMENTS_ENVIRONMENT` | payments | `test_mode` (default) or `live_mode`. A production server won't start in test mode, because test cards would mark real invoices paid |
| `DODO_PAYMENTS_ALLOW_TEST_MODE` | staging only | `1` lets a production build run payments in test mode |
| `GMAIL_ADDRESS` | email | A Gmail account to send from, if you have no domain. Needs `GMAIL_APP_PASSWORD` too |
| `GMAIL_APP_PASSWORD` | email | A Google app password for that account (needs 2-Step Verification) |
| `BREVO_API_KEY` | email | Sends through Brevo's free plan, no domain needed. Needs `BREVO_SENDER` too |
| `BREVO_SENDER` | email | An address verified in Brevo; replies go there |
| `BREVO_KEY_EXPIRES` | optional | The key's expiry date (`YYYY-MM-DD`). From a month before, the studio gets a weekly email and **Outbox** shows a warning |
| `RESEND_API_KEY` | email | Sends through Resend instead (needs a verified domain). With none of these, emails are only kept on **Studio > Outbox** |
| `EMAIL_FROM` | email | e.g. `JustShipItAnon <hello@yourdomain.com>`, on a domain verified in Resend |
| `STUDIO_NOTIFY_EMAIL` | optional | Where studio alerts go (comma-separated). Default: every admin account |

<details>
<summary><strong>Copy-paste template</strong></summary>

```bash
APP_URL=http://localhost:3000
# TURSO_DATABASE_URL=libsql://your-db-your-org.turso.io   # Vercel: required
# TURSO_AUTH_TOKEN=
# DATABASE_PATH=/var/data/justshipitanon.db              # own server, without Turso
# ADMIN_EMAIL=you@yourstudio.com
# ADMIN_PASSWORD=change-me
# TRUSTED_PROXY_HOPS=1              # behind nginx, Caddy, Railway, Fly…
CURRENCY=USD

# GOOGLE_CLIENT_ID=
# GOOGLE_CLIENT_SECRET=

DODO_PAYMENTS_API_KEY=
DODO_PAYMENTS_WEBHOOK_KEY=
DODO_PAYMENTS_PRODUCT_ID=
DODO_PAYMENTS_ENVIRONMENT=test_mode
# DODO_PAYMENTS_ALLOW_TEST_MODE=1   # staging servers only

GMAIL_ADDRESS=
GMAIL_APP_PASSWORD=
# or Brevo's free plan:
BREVO_API_KEY=
BREVO_SENDER=
# or, with a domain verified in Resend:
RESEND_API_KEY=
EMAIL_FROM="Your Studio <hello@yourstudio.com>"
# STUDIO_NOTIFY_EMAIL=you@yourstudio.com
```
</details>

## Integrations

### Sign in with Google

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), set up the **OAuth consent screen** (External). The `openid`, `email` and `profile` scopes need no review.
2. **Create credentials > OAuth client ID > Web application**, with the authorized redirect URI `{APP_URL}/api/auth/google/callback` (locally: `http://localhost:3000/api/auth/google/callback`).
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and restart.

How it behaves:

- **Google never creates accounts.** It signs people into accounts the studio already made, matched by their Google-verified email. Anyone else is told to ask the studio.
- **A different Google email works too.** Signed-in users can connect any Google account from **Account > Google sign-in**, and disconnect it once they have a password.
- **Invited clients can skip the temporary password.** Signing in with Google proves who they are, so the emailed temporary password is retired. They can set a password later from Account.
- **Links follow the Google account, not the email**, so changing either email doesn't break sign-in. One Google account can be linked to one login only.

### Payments with Dodo Payments

1. In the Dodo dashboard, create **one product**: one-time, **"pay what you want"** turned on, in your `CURRENCY`. Call it something like *Invoice payment*. Each checkout is fixed to the exact invoice amount, so this single product covers every invoice.
2. Create an API key.
3. Add a webhook (**Developer > Webhooks**) to `https://YOUR_DOMAIN/api/payments/webhook`, subscribed to `payment.succeeded` and `payment.failed`.
4. Pay a test invoice in **test mode** first. Switch to `live_mode` once Dodo has verified your business.

Good to know:

- **No webhook needed locally.** When a client comes back from checkout, the invoice page asks Dodo for the payment directly.
- **Fakes are rejected.** Forged webhooks, underpayments, the wrong currency and pending payments never mark an invoice paid.
- **Duplicates are harmless.** If the same payment is reported twice, the client is emailed once.
- **Sales tax:** Dodo is a merchant of record and may add tax on top. An invoice counts as paid when the payment covers at least its amount.

### Email

Three ways to send, and nothing leaves the server until one is set: every email is shown on **Studio > Outbox** exactly as it would arrive.

- **Gmail, no domain needed.** Make a Gmail account for the studio, turn on 2-Step Verification, create an app password at <https://myaccount.google.com/apppasswords>, and set `GMAIL_ADDRESS` and `GMAIL_APP_PASSWORD`. Emails come from that address. Gmail allows about 500 a day.
- **Brevo, no domain needed.** Sign up for Brevo's free plan (300 emails a day), verify a sender address under **Senders**, create an API key under **SMTP & API**, and set `BREVO_API_KEY` and `BREVO_SENDER`. Without a domain, Brevo may send from one of its own addresses under your studio's name; replies still go to `BREVO_SENDER`. Gmail is used instead when both are set. Brevo disables keys unused for 90 days, so a weekly schedule (`brevo-keepalive` in `vercel.json`) uses the key once; Brevo's **Authorized IPs** blocking must be off for API keys, because Vercel's addresses change.
- **Resend, with your own domain.** Verify the domain in Resend, then set `RESEND_API_KEY` and `EMAIL_FROM`. Used instead of the others when set.

| Event | Client gets | Studio gets |
|---|---|---|
| Deliverable shipped | "Ready for review" | |
| Client approves or requests changes | | Their decision and note |
| New message | Yes, if the studio wrote it | Yes, if the client wrote it |
| Invoice sent | A link to pay | |
| Invoice paid | Receipt | Yes, if paid online |
| New brief from the website | Short confirmation | The full brief |

Emails are sent after the page responds, so clicks never wait on the provider. Failed sends show up on the Outbox page.

## Going live

Two ways to host it:

- **Vercel, with a Turso database.** Vercel's servers have no lasting disk, so the data lives in Turso. Steps below.
- **Your own server with a disk** (a VPS, Railway, or Fly.io with a volume), keeping the SQLite file. Set `DATABASE_PATH` to a file on the persistent disk, and back it up regularly: your whole business lives in it.

### Deploy on Vercel with Turso

```bash
# 1. Create the database (Turso CLI: https://docs.turso.tech/cli/installation)
turso auth login
turso db create justshipitanon        # add --location <region> close to your Vercel region
turso db show justshipitanon --url    # TURSO_DATABASE_URL
turso db tokens create justshipitanon # TURSO_AUTH_TOKEN

# 2. Link this folder to a Vercel project (the CLI is a dev dependency)
npx vercel login
npx vercel link

# 3. Environment variables (each command asks for the value)
npx vercel env add TURSO_DATABASE_URL production
npx vercel env add TURSO_AUTH_TOKEN production
npx vercel env add APP_URL production          # e.g. https://justshipitanon.vercel.app
npx vercel env add ADMIN_EMAIL production
npx vercel env add ADMIN_PASSWORD production   # required for the first start with Turso
npx vercel env add TRUSTED_PROXY_HOPS production  # 1
# plus any Google, Dodo and Resend keys you use

# 4. Deploy
npx vercel --prod
```

`vercel.json` runs the functions in `bom1` (Mumbai) because the database is in the same region; change `regions` to the Vercel region nearest your Turso database, or every query crosses the world. The first request creates the tables and your studio login. `package.json` asks for Node 22.13 or newer, which Vercel honours. To keep the same data while developing, put the two Turso variables in `.env.local` too; leave them out to use a local file.

### Checklist

- [ ] **Set `APP_URL`.** The server refuses to serve requests without it, rather than trust the spoofable `Host` header.
- [ ] **Set the database:** `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, or `DATABASE_PATH` on a persistent disk.
- [ ] **Set `ADMIN_EMAIL` and `ADMIN_PASSWORD`**, or (local file only) sign in with the one-time password from `initial-passwords.txt` next to the database (the startup log says where).
- [ ] **Set `TRUSTED_PROXY_HOPS=1`** if a reverse proxy or platform load balancer sits in front of the app (it almost always does). The startup log warns while it's unset.
- [ ] **Add the Dodo keys**, with `DODO_PAYMENTS_ENVIRONMENT=live_mode`, and one email provider (Brevo, Gmail or Resend).
- [ ] **Optional: Google sign-in.** Add `https://YOUR_DOMAIN/api/auth/google/callback` to the OAuth client's redirect URIs.
- [ ] **Build and run:** `npm ci && npm run build && npm start`. Set `APP_URL` before building too: HSTS is switched on at build time when it's `https://`.
- [ ] **Check the security headers:** `npm run security:check -- https://YOUR_DOMAIN`.
- [ ] **Turn on two-step sign-in** for the studio login (Account → Two-step sign-in), then delete `ADMIN_PASSWORD` from the host.
- [ ] **Check Studio > Outbox:** it should show email as *Live* and payments as *On*.
- [ ] **Back up the database regularly.** Your whole business lives in it. Turso keeps point-in-time backups; a local file is yours to copy.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Run the production build (needs `APP_URL`) |
| `npm run lint` | ESLint |
| `npm run security:check` | Checks the security policy, then a running app's headers, CSP nonces and login redirects. Defaults to `http://localhost:3000`; pass a URL to check a deployment, or `--offline`. Exits non-zero on any failure |
| `npm run security:attack` | Builds the app, starts it on a throwaway database, and tries to break in: other clients' data, studio-only actions as a client or stranger, forged requests, script injection, password-guess bursts, two-step codes. Never touches your data or a deployed site. Exits non-zero on any failure |
| `npm run stress` | Builds the app, starts it on a throwaway database, and measures pages and actions under rising load, floods the forms, sends oversized requests and watches memory. Never touches your data or a deployed site |
| `npm run pitch:check` | Checks the wording and the live copy of the developer pitch page: no prices, one contact address, nothing presented as available before it is. Pass a URL to check a deployment, or `--offline` |

Every push to `main` and every pull request runs `.github/workflows/checks.yml` on GitHub: `npm audit` of the shipped packages, lint, the type check, `pitch:check --offline` and `security:attack`. None of them needs a secret. Vercel's **Deployment Checks** (Settings → Build and Deployment) require the `checks` job for production, so a push that fails it is built but never goes live; the previous deployment keeps serving. **Force Promote** on the deployment page overrides that. Renaming the job means selecting it again there.

## Project structure

```
src/
├── content/site.ts              all marketing copy, prices and FAQ (edit this to rebrand)
├── content/for-developers.ts    copy for the developer pitch page
├── proxy.ts                     per-request CSP nonce
├── instrumentation.ts           startup checks (APP_URL, Turso on Vercel, payment mode, proxy setup)
├── app/
│   ├── (site)/                  marketing site and brief form
│   ├── login/                   the one sign-in page
│   ├── admin/                   studio dashboard
│   ├── portal/                  client portal
│   ├── account/                 profile, password, Google sign-in
│   ├── invoices/[id]/           printable invoice and "Pay online"
│   ├── for-developers/          pitch page for freelance developers (shared by link, not indexed)
│   ├── error.tsx                friendly error page (global-error.tsx for the root layout)
│   ├── actions/                 server actions (each re-checks sign-in and ownership)
│   └── api/
│       ├── auth/google/         Google sign-in start and callback
│       ├── payments/webhook/    Dodo Payments webhook
│       └── schedules/           weekly Brevo key keep-alive (a private Vercel schedule)
├── components/                  UI, including the project page and the milestone route
└── lib/
    ├── db.ts                    Turso or local SQLite, schema, migrations, first-run setup
    ├── auth.ts                  sessions, requireUser(), trusted devices
    ├── password.ts              scrypt hashing
    ├── totp.ts                  authenticator-app codes for two-step sign-in
    ├── theme.ts                 light / dark / system theme cookie
    ├── google.ts                Google sign-in (OpenID Connect with PKCE)
    ├── security.ts              CSP and security headers
    ├── rate-limit.ts            login, brief and message throttling
    ├── queries.ts               reads, paging and per-user access checks
    ├── payments.ts              Dodo client and marking invoices paid
    ├── notify.ts                who gets emailed for each event
    └── email.ts                 email template, Resend / Gmail / Brevo senders, outbox
scripts/security-check.ts        the security:check script
scripts/security-attack.ts       the security:attack script
scripts/stress-test.ts           the stress script
scripts/pitch-check.ts           the pitch:check script
.github/workflows/checks.yml     the checks run on every push (required before production goes live)
public/brand/                    logo, mark and social image (SVG and PNG)
```

## Security

All policy lives in `src/lib/security.ts`, and `npm run security:check` verifies it.

**Accounts and sign-in**

- No demo accounts or default passwords. A fresh install has only the studio login, with a one-time password unless you set one.
- Passwords are hashed with scrypt, off the main thread, so a login flood can't slow pages down. Older bcrypt hashes still work and are upgraded at the next sign-in.
- Session tokens are random, stored hashed, and kept in httpOnly cookies. Changing a password signs out every other device.
- Temporary passwords (new clients, resets, first run) are random 80-bit codes like `7kq2-m9xa-c4tp-h83n`, and must be replaced before anything else opens.
- The studio login can require a code from an authenticator app (two-step sign-in), its sessions last 12 hours, and it can't be signed into with Google.
- Google sign-in uses the authorization-code flow with PKCE and a one-time `state` and `nonce`, and checks the ID token's issuer, audience and expiry. It only signs in to existing accounts.
- Unknown emails and Google-only accounts take as long to fail a password check as real ones, so timing doesn't reveal which accounts exist.

**Access**

- Every server action re-checks who's signed in and whether they own the data. Other clients' projects return 404.
- Sign-in redirects stay on this site: `?next=` only accepts same-site paths.

**The browser**

- A strict Content-Security-Policy with a fresh nonce on every request: injected `<script>` tags and `onclick=` handlers don't run, pages can't be framed, and forms only post to the app or the payment checkout.
- Hardening headers on every response: `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS when `APP_URL` is `https://`.
- Anything a user types is escaped before it goes into an email, and Outbox previews run in a sandboxed frame.

**Abuse limits**

- 8 failed sign-ins per account (or 30 per IP) lock out for 15 minutes, and so do 8 wrong "current password" guesses on `/account`.
- Browsers you've signed in from before keep their own failed-sign-in count, so someone guessing your password elsewhere can't lock you out.
- The brief form takes 5 briefs per IP and 2 per email address an hour, so it can't be used to flood an inbox. Project messages are capped, and so are the emails they trigger.
- Per-IP limits need `TRUSTED_PROXY_HOPS`; the rest always apply. Counters are kept in the database (keys hashed), so they hold across every server instance on serverless hosts.

**Payments and data**

- Webhooks are signature-verified, and amounts are checked against the invoice.
- No double charges: a second "Pay" click waits for the first and reuses its checkout (the lock is in the database, so it works across server instances), and a paid invoice never opens a new one. A stray second payment is flagged on the timeline, and the studio is emailed to refund it.
- Payments can't run in test mode in production unless you opt in for staging.
- A local database file is readable by its owner only, and profile fields have length limits.

## Performance

Stress-tested at about 10 times a busy studio (500 clients, 3,000 projects, 60k messages, 20k emails) on one Node process. Admin lists are paginated with search, long project threads show the latest 100 messages with "show older", and every page renders in roughly 10 to 30 ms. One process served about 300 public page loads, 175 client page loads or 150 message posts a second. `npm run stress` reruns the load checks. If you outgrow that, put a CDN in front of the marketing pages first. These figures are for a local file; with Turso every query is a network round trip, so create the database in the region closest to your Vercel functions.

## Tech stack

- **Next.js 16** (App Router, Server Actions) and **React 19**
- **TypeScript**, **Tailwind CSS 4** and **Zod**
- **SQLite**: Node's built-in `node:sqlite` for a local file, or **Turso** through `@libsql/client`
- **Dodo Payments** for payments, **Brevo**, **Gmail** or **Resend** for email, **Google** for optional sign-in
- **Vercel** hosting with a weekly **Vercel Schedule** for email upkeep
