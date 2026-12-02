# JustShipItAnon

A white-label product studio in one Next.js app:

- **Marketing site** (`/`, `/start`): services, process, client-portal preview, pricing, FAQ and a project brief form that lands in the studio's lead inbox.
- **Studio dashboard** (`/admin`): projects, clients, leads, invoices.
- **Client portal** (`/portal`): a live tracking page per project where clients review deliverables, read updates, message the team and see invoices.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

The SQLite database is created and seeded on first request at `data/justshipitanon.db`. Delete that file to start fresh.

Demo accounts (shown on `/login` in dev only):

| Role   | Email                      | Password        |
| ------ | -------------------------- | --------------- |
| Studio | `admin@justshipitanon.dev` | `shipit-admin`  |
| Client | `client@example.com`       | `shipit-client` |

These demo logins and the sample projects exist **only in development**. In production (`npm start`) the first run creates just the studio login: from `ADMIN_EMAIL` / `ADMIN_PASSWORD` if set, otherwise with a random password printed once in the server log. Set `SEED_DEMO=1` if you want the sample data in production anyway (its passwords are random too).

## The loop

1. A prospect sends a brief on `/start` → it appears in **Leads**.
2. **Convert to client** creates their account and shows a one-time password to send them.
3. **Open a project** with milestones, dates and budget.
4. **Ship a deliverable** (title + link + notes). Same title again = a new version.
5. The client **approves** or **requests changes** with a note. The note also lands in the message thread.
6. Send **invoices** from the project page. Clients see only sent/paid ones and can print or save them as PDF.

Every action is written to the project's activity timeline.

## Stack

- Next.js 16 (App Router, Server Actions), React 19, Tailwind CSS 4, TypeScript
- SQLite via Node's built-in `node:sqlite` (needs **Node 22.5+**; no native modules, no ORM)
- Session auth: bcrypt password hashes, random session tokens stored hashed, httpOnly cookies
- Zod for input validation

`cacheComponents` is turned off in `next.config.ts` on purpose: almost every page reads the session and the database per request.

## Where things live

```
src/content/site.ts        all marketing copy, prices, FAQ: edit this to rebrand
src/lib/db.ts              schema, first-run seed, query helpers
src/lib/auth.ts            sessions, requireUser()
src/lib/queries.ts         read queries + per-user access checks
src/app/actions/*.ts       server actions (each re-checks auth and ownership)
src/components/project-view.tsx   the shared project tracking page
src/lib/notify.ts          who gets emailed for each event
src/lib/email.ts           email template, Resend sender, outbox log
src/lib/payments.ts        Dodo Payments client + marking invoices paid
src/app/api/payments/webhook/route.ts   Dodo Payments webhook
```

## Deploying

This needs a host with a **persistent disk** (a VPS, Fly.io or Railway with a volume, etc.) because SQLite is a file. Serverless hosts like Vercel will lose the data. Set `DATABASE_PATH` to a file on the volume.

**`APP_URL` is required in production** (e.g. `https://portal.yourstudio.com`): links in emails and payment return URLs are built from it, and the server refuses to serve requests without it rather than trusting the spoofable `Host` header.

## Payments and email

Both are optional and switch on from environment variables (copy `.env.example` to `.env.local`). Without them the app works as before.

**Online payments (Dodo Payments).** Clients get a "Pay online" button on every sent invoice. Paying marks the invoice paid, logs it on the project and emails a receipt. To switch it on:
1. In the Dodo dashboard create **one product**: one-time, **pay what you want** turned on, in the same currency as `CURRENCY`. Name it something like "Invoice payment". The app sets the exact invoice amount on every checkout, so this one product covers all invoices. Put its id in `DODO_PAYMENTS_PRODUCT_ID`.
2. Create an API key and put it in `DODO_PAYMENTS_API_KEY`.
3. Add a webhook (Developer → Webhooks) pointing to `https://YOUR_DOMAIN/api/payments/webhook` with `payment.succeeded` and `payment.failed`, and put its secret in `DODO_PAYMENTS_WEBHOOK_KEY`.
4. Test with test-mode keys first. Set `DODO_PAYMENTS_ENVIRONMENT=live_mode` only when you're ready to take real money.

Locally, webhooks can't reach `localhost`, but you don't need them there: when the client returns from checkout the invoice page asks Dodo for the payment directly. Dodo is a merchant of record and may add sales tax on top; an invoice counts as paid when the payment covers at least its amount.

**Email (Resend).** Set `RESEND_API_KEY` and `EMAIL_FROM` (an address on a domain you've verified in Resend). Without a key, nothing is sent: every email is kept on **Studio → Outbox**, rendered exactly as it would arrive.

Who gets what:

| Event | Client | Studio |
|---|---|---|
| Deliverable shipped | ✓ "ready for review" | |
| Client approves / requests changes | | ✓ with their note |
| New message | ✓ if the studio wrote it | ✓ if the client wrote it |
| Invoice sent | ✓ with link to pay | |
| Invoice paid | ✓ receipt | ✓ if paid online |
| New brief from the website | ✓ short confirmation | ✓ with the full brief |

Studio emails go to `STUDIO_NOTIFY_EMAIL` (comma-separated) or, if unset, every admin account. Emails send after the page responds, so clicks never wait on the provider; failures are recorded on the Outbox page.
