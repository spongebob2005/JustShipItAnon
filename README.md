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
  <img alt="SQLite via node:sqlite" src="https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?style=for-the-badge&logo=sqlite&logoColor=white">
  <img alt="Payments: Dodo Payments" src="https://img.shields.io/badge/Payments-Dodo_Payments-ff4f00?style=for-the-badge">
  <img alt="Email: Resend" src="https://img.shields.io/badge/Email-Resend-000000?style=for-the-badge&logo=resend&logoColor=white">
</p>

---

## Launch video

https://github.com/user-attachments/assets/ac423560-6f08-435c-8681-2bd919dfb9bf

## What's inside

| | Where | What it does |
|---|---|---|
| 🌐 **Marketing site** | `/`, `/start` | Services, process, pricing, FAQ, and a brief form that drops straight into your lead inbox |
| 🛠️ **Studio dashboard** | `/admin` | Projects, clients, leads, invoices, and an outbox of every email the app sends |
| 📦 **Client portal** | `/portal` | A live tracking page per project: milestones, deliverables to approve, messages, invoices |
| 💳 **Online payments** | invoice pages | Clients pay invoices through Dodo Payments; paid invoices update themselves |
| ✉️ **Email notifications** | automatic | Clients and the studio hear about every ship, review, message, invoice and payment |

## Quick start

```bash
npm install
npm run dev     # http://localhost:3000
```

That's it: no database server and no API keys. On the first request a SQLite file is created (`data/justshipitanon.db`; delete it to start fresh) with one account: the studio login. It starts empty: there are no demo accounts or sample projects.

To sign in the first time, either set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env.local` before the first start, or use the one-time password written to `data/initial-passwords.txt` (you choose your own right after). Then add a client from **Clients** and open a project for them.

Everyone signs in at `/login`: clients land on their project overview, the studio on its dashboard.

**Requirements:** Node.js **22.13 or newer**. The app uses Node's built-in `node:sqlite`, so there are no native modules to compile.

## How a project flows

```
 Brief ──▶ Lead ──▶ Client ──▶ Project ──▶ Ship ──▶ Review ──▶ Invoice ──▶ Paid
 /start    inbox    account    milestones  v1, v2…  approve /   sent to     online or
                    + one-time                      request     portal      marked by
                    password                        changes                 the studio
```

1. A prospect sends a brief on `/start`, and it lands in **Leads**.
2. **Convert to client** creates their account and shows a temporary password to send them. They choose their own at first login.
3. **Open a project** with milestones, dates and a budget.
4. **Ship a deliverable** (title, link, notes). Shipping the same title again creates a new version.
5. The client **approves**, or **requests changes** with a note that also goes into the message thread.
6. **Send an invoice.** Clients can pay it online, or print it and save it as a PDF.

Every step is recorded on the project's activity timeline and triggers the right email.

## Configuration

Create a `.env.local` file in the project root (it's git-ignored). **Everything is optional in development**; without keys, payments are hidden and emails go to the Outbox only.

| Variable | Needed for | Notes |
|---|---|---|
| `APP_URL` | **production (required)** | Public address, e.g. `https://portal.yourstudio.com`. Used for links in emails and payment return URLs |
| `DATABASE_PATH` | production | SQLite file location. Default `data/justshipitanon.db`; point it at a persistent disk |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first run | Your studio login. If no password is set, a random one is written to `initial-passwords.txt` next to the database (owner-only, never to the log). You choose your own at first login, and the file is deleted then |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in | Shows "Continue with Google" on the sign-in page (see below) |
| `CURRENCY` | optional | Invoice currency, default `USD` |
| `DODO_PAYMENTS_API_KEY` | payments | From the Dodo dashboard |
| `DODO_PAYMENTS_PRODUCT_ID` | payments | Your "pay what you want" product (see below) |
| `DODO_PAYMENTS_WEBHOOK_KEY` | payments | Webhook signing secret |
| `DODO_PAYMENTS_ENVIRONMENT` | payments | `test_mode` (default) or `live_mode`. In production the server won't start with payments in test mode, because test cards would mark real invoices paid |
| `DODO_PAYMENTS_ALLOW_TEST_MODE` | staging only | `1` lets a production build run payments in test mode, for a staging server |
| `TRUSTED_PROXY_HOPS` | production, behind a proxy | How many reverse proxies you run in front of the app (usually `1`). Turns on per-IP rate limits. Leave unset if the app faces the internet directly: the IP header could then be faked |
| `RESEND_API_KEY` | email | Without it, emails are only kept on **Studio → Outbox** |
| `EMAIL_FROM` | email | e.g. `JustShipItAnon <hello@yourdomain.com>`, on a domain verified in Resend |
| `STUDIO_NOTIFY_EMAIL` | optional | Where studio alerts go (comma-separated). Default: every admin account |

<details>
<summary><strong>Copy-paste template</strong></summary>

```bash
APP_URL=http://localhost:3000
# DATABASE_PATH=/var/data/justshipitanon.db
# ADMIN_EMAIL=you@yourstudio.com
# ADMIN_PASSWORD=change-me
CURRENCY=USD

DODO_PAYMENTS_API_KEY=
DODO_PAYMENTS_WEBHOOK_KEY=
DODO_PAYMENTS_PRODUCT_ID=
DODO_PAYMENTS_ENVIRONMENT=test_mode
# DODO_PAYMENTS_ALLOW_TEST_MODE=1   # staging servers only
# TRUSTED_PROXY_HOPS=1              # behind nginx, Caddy, Railway, Fly…

RESEND_API_KEY=
EMAIL_FROM="Your Studio <hello@yourstudio.com>"
# STUDIO_NOTIFY_EMAIL=you@yourstudio.com
```
</details>

### 💳 Payments with Dodo Payments

1. In the Dodo dashboard, create **one product**: one-time, **"pay what you want"** turned on, in your `CURRENCY`. Call it something like *Invoice payment*. The app fixes each checkout to the exact invoice amount, so this single product covers every invoice.
2. Create an API key.
3. Add a webhook (**Developer → Webhooks**) to `https://YOUR_DOMAIN/api/payments/webhook`, subscribed to `payment.succeeded` and `payment.failed`.
4. Pay a test invoice in **test mode** first. Switch to `live_mode` only when Dodo has verified your business.

Good to know:
- **No webhook needed locally.** When a client comes back from checkout, the invoice page asks Dodo for the payment directly.
- **Fakes are rejected.** Forged webhooks, underpayments, the wrong currency, and pending payments never mark an invoice paid.
- **Duplicates are harmless.** If the same payment is reported twice, the client is only emailed once.
- **Sales tax:** Dodo is a merchant of record and may add tax on top. An invoice counts as paid when the payment covers at least its amount.

### 🔑 Sign in with Google

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), configure the **OAuth consent screen** (External; the `openid`, `email` and `profile` scopes need no review).
2. **Create credentials → OAuth client ID → Web application.** Add the authorized redirect URI `{APP_URL}/api/auth/google/callback`, e.g. `http://localhost:3000/api/auth/google/callback` locally.
3. Put the client ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and restart.

How it behaves:
- **Google never creates accounts.** It signs someone into the account the studio already made, matched by their Google-verified email. Anyone else is told to ask the studio.
- **Different Google email?** Signed-in users can connect any Google account from **Account → Google sign-in**, and disconnect it again once they have a password.
- **Invited clients can skip the temporary password.** Signing in with Google proves who they are, so the emailed temporary password is retired. They can set a password later from Account.
- Once linked, the account follows the Google account (not the email), so changing either email doesn't break sign-in. One Google account can be linked to one login only.

### ✉️ Email with Resend

Set `RESEND_API_KEY` and `EMAIL_FROM`, after verifying your domain in Resend. Until then, nothing leaves the server: every email is shown on **Studio → Outbox** exactly as it would arrive.

| Event | Client gets | Studio gets |
|---|---|---|
| Deliverable shipped | "Ready for review" | |
| Client approves / requests changes | | ✓ with their note |
| New message | ✓ if the studio wrote it | ✓ if the client wrote it |
| Invoice sent | ✓ with a link to pay | |
| Invoice paid | Receipt | ✓ if paid online |
| New brief from the website | Short confirmation | ✓ with the full brief |

Emails are sent after the page responds, so clicks never wait on the provider, and failed sends show up on the Outbox page.

## Going live

- [ ] **Pick a host with a persistent disk**, such as a VPS, Railway, or Fly.io with a volume. SQLite is a file, so serverless hosts like Vercel would lose your data.
- [ ] **Set `APP_URL`.** The server refuses to serve requests without it, rather than trust the spoofable `Host` header.
- [ ] **Set `DATABASE_PATH`** to a file on the persistent disk.
- [ ] **Set `ADMIN_EMAIL` and `ADMIN_PASSWORD`**, or log in with the generated password from `initial-passwords.txt` next to the database file (the startup log says where) and choose your own.
- [ ] **Add the Dodo and Resend keys** (see above), with `DODO_PAYMENTS_ENVIRONMENT=live_mode`.
- [ ] **Optional: Google sign-in.** Add `https://YOUR_DOMAIN/api/auth/google/callback` to the OAuth client's redirect URIs and set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
- [ ] **Set `TRUSTED_PROXY_HOPS=1`** if a reverse proxy or platform load balancer sits in front of the app (it almost always does). The startup log warns while it's unset.
- [ ] **Build and run:** `npm ci && npm run build && npm start`. Set `APP_URL` before building too: HSTS is switched on at build time when it is `https://`.
- [ ] **Check the security headers:** `npm run security:check -- https://YOUR_DOMAIN`.
- [ ] **Back up the database file regularly.** Your whole business lives in it.
- [ ] **Check Studio → Outbox:** it should show email as *Live* and payments as *On*.

## Project structure

```
src/
├── content/site.ts            ← all marketing copy, prices and FAQ (edit this to rebrand)
├── app/
│   ├── (site)/                marketing site + brief form
│   ├── admin/                 studio dashboard (projects, clients, leads, invoices, outbox)
│   ├── portal/                client portal
│   ├── invoices/[id]/         printable invoice + "Pay online"
│   ├── actions/               server actions (each re-checks login and ownership)
│   └── api/payments/webhook/  Dodo Payments webhook
├── components/                UI, including the shared project tracking page
├── lib/
│   ├── db.ts                  schema, migrations, first-run seed
│   ├── auth.ts                sessions and requireUser()
│   ├── queries.ts             reads + per-user access checks
│   ├── payments.ts            Dodo client + marking invoices paid
│   ├── notify.ts              who gets emailed for each event
│   └── email.ts               email template, Resend sender, outbox
└── instrumentation.ts         startup checks (APP_URL in production)
public/brand/                  logo, mark, social image (SVG + PNG)
```

## Performance

Stress-tested at about 10× a busy studio (500 clients, 3,000 projects, 60k messages, 20k emails) on one Node process:
admin lists are paginated with search (25–50 rows a page), long project threads show the latest 100 messages with
"show older", and every page renders in roughly 10–30 ms. One process served about 300 public page loads, 175 client
page loads or 150 message posts a second. If you outgrow that, put a CDN in front of the marketing pages first.

## Tech stack

**Next.js 16** (App Router, Server Actions) · **React 19** · **Tailwind CSS 4** · **TypeScript** · **SQLite** via `node:sqlite` · **Zod** · **Dodo Payments** · **Resend**

## Security notes

- Passwords are hashed with scrypt (Node's built-in, run off the main thread, so a login flood can't slow pages down; extra attempts under a flood are turned away). Older bcrypt hashes still work and are upgraded at the next login. Session tokens are random and stored hashed, in httpOnly cookies.
- Every server action re-checks who's logged in and whether they own the data. Other clients' projects return 404.
- Anything a user types is escaped before it goes into an email. Email previews on the Outbox run in a sandboxed frame.
- Payment webhooks are signature-verified, and amounts are checked against the invoice.
- There are no demo accounts or default passwords: a fresh install has only the studio login, with a one-time password unless you set one.
- **Google sign-in** uses the authorization-code flow with PKCE, a one-time `state` and `nonce` (kept in a short-lived httpOnly cookie scoped to the callback), and checks the ID token's issuer, audience and expiry. It only signs in to existing accounts, by verified email or a previously linked Google account.
- **Strict Content-Security-Policy.** `src/proxy.ts` issues a fresh nonce on every request, and only scripts carrying it can run, so injected `<script>` tags and `onclick=` handlers are blocked. Pages can't be framed (clickjacking), and forms can only post to the app or the payment checkout.
- **Hardening headers on every response** (`next.config.ts`): `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS when `APP_URL` is `https://`. No `X-Powered-By`.
- **Login redirects stay on this site.** `?next=` only accepts same-site paths (`//evil.com`, `/\evil.com` and the like are dropped).
- **Brute-force and spam throttling.** 8 failed logins per account (or 30 per IP) lock out for 15 minutes, and so do 8 wrong "current password" guesses on `/account`. The brief form takes 5 briefs per IP and 2 per email address an hour, so it can't be used to flood someone's inbox. Project messages are capped, and at most 6 an author's message emails go out per thread every 10 minutes. Per-IP limits need `TRUSTED_PROXY_HOPS`; the rest always apply.
- **Changing a password signs out every other device** and gives the current browser a fresh session.
- **Temporary passwords** (new clients, resets, first run) are random 80-bit codes like `7kq2-m9xa-c4tp-h83n`, and must be replaced at first login before anything else opens. First-run passwords go to an owner-only file, never to the log.
- **Lockouts can't be used against you.** Browsers you've logged in from before keep their own failed-login count, so someone guessing your password elsewhere can't lock you out of your usual browser.
- **No double charges.** A second "Pay" click reuses the open checkout, and a paid invoice never opens a new one. If a second payment still arrives (say, from an old checkout tab), it's flagged on the project timeline and the studio is emailed to refund it.
- **Profile fields have length limits**, and the database file is readable by its owner only.
- **Payments can't run in test mode in production** unless you opt in for staging.
- All policy lives in `src/lib/security.ts`. Run `npm run security:check` to verify it (see Scripts).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Run the production build (needs `APP_URL`) |
| `npm run lint` | ESLint |
| `npm run security:check` | Checks the security policy, then a running app's headers, CSP nonces and login redirects (default `http://localhost:3000`; pass a URL to check a deployment, or `--offline`). Exits non-zero on any failure |
