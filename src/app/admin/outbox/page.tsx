import type { Metadata } from "next";
import { ListFilters, Pager } from "@/components/list-controls";
import { Badge, Empty, PageHeader, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { BREVO_KEY_WARN_DAYS, brevoAccount, brevoKeyExpiry, daysUntil, emailMode, gmailAccount, paymentsEnabled } from "@/lib/config";
import { all, get } from "@/lib/db";
import { ago } from "@/lib/format";
import { likeAny, pageQuery, type SearchParams, toPage } from "@/lib/paging";
import type { EmailLog } from "@/lib/types";

export const metadata: Metadata = { title: "Outbox" };

const tone = { sent: "good", logged: "info", failed: "bad" } as const;
const label = { sent: "Sent", logged: "Outbox only", failed: "Failed" } as const;

export default async function OutboxPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser("admin");
  // 25 per page: each row carries a whole email for its preview.
  const query = pageQuery(await searchParams, 25);
  const status = Object.hasOwn(tone, query.status) ? query.status : "";
  const conditions = [status && "status = ?", query.q && "(subject LIKE ? ESCAPE '\\' OR to_email LIKE ? ESCAPE '\\')"].filter(Boolean);
  const params = [...(status ? [status] : []), ...(query.q ? [likeAny(query.q), likeAny(query.q)] : [])];
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const [totalRow, emails, statusRows] = await Promise.all([
    get<{ n: number }>(`SELECT COUNT(*) AS n FROM emails ${where}`, ...params),
    all<EmailLog>(`SELECT * FROM emails ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...params, query.limit, query.offset),
    all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM emails GROUP BY status"),
  ]);
  const page = toPage(emails, totalRow?.n ?? 0, query);
  const count = (s: string) => statusRows.find((r) => r.status === s)?.n ?? 0;
  const mode = emailMode();
  const live = mode !== "outbox";
  const emailHint =
    mode === "resend"
      ? "sending through Resend"
      : mode === "gmail"
        ? `sending from ${gmailAccount()?.user}`
        : mode === "brevo"
          ? `sending through Brevo, replies to ${brevoAccount()?.sender}`
          : "set the Gmail, Brevo or Resend settings to send for real";
  // Brevo keys stop on their expiry date; say so here from a month before (the weekly check emails too).
  const keyExpires = mode === "brevo" ? brevoKeyExpiry() : null;
  const keyDaysLeft = keyExpires ? daysUntil(keyExpires) : null;
  const keyWhen = keyExpires?.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      <PageHeader kicker="Notifications" title="Outbox" />

      <div className="mb-6 grid gap-4 grid-cols-1 sm:grid-cols-3">
        <Stat label="Email" value={live ? "Live" : "Outbox mode"} hint={keyWhen ? `${emailHint} · key expires ${keyWhen}` : emailHint} />
        <Stat label="Online payments" value={paymentsEnabled() ? "On" : "Off"} hint={paymentsEnabled() ? `Dodo Payments · ${process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" ? "live" : "test mode"}` : "set the DODO_PAYMENTS_ keys to turn on"} />
        <Stat label="Failed sends" value={count("failed")} hint={`${count("sent")} sent · ${count("logged")} outbox only`} accent={count("failed") > 0} />
      </div>

      {keyDaysLeft !== null && keyDaysLeft <= BREVO_KEY_WARN_DAYS && (
        <p className="mb-6 border-2 border-bad bg-paper-2 px-4 py-3 text-sm">
          <strong>
            {keyDaysLeft > 0 ? `The Brevo API key expires on ${keyWhen} (in ${keyDaysLeft} day${keyDaysLeft === 1 ? "" : "s"}).` : `The Brevo API key expired on ${keyWhen}.`}
          </strong>{" "}
          Make a new one in Brevo (Settings → SMTP &amp; API → API Keys, Transactional email: All), put it in Vercel as
          BREVO_API_KEY, set BREVO_KEY_EXPIRES to its new expiry date, and redeploy.
        </p>
      )}

      {!live && (
        <p className="mb-6 border-2 border-ink bg-paper-2 px-4 py-3 text-sm">
          No email provider is set, so nothing leaves this server. Every notification the app would send is kept here
          instead, exactly as the recipient would see it.
        </p>
      )}

      <ListFilters
        path="/admin/outbox"
        query={query}
        placeholder="Search subjects or recipients"
        statuses={(["sent", "logged", "failed"] as const).map((s) => ({ value: s, label: label[s] }))}
      />
      {emails.length === 0 ? (
        <Empty>{query.q || status ? "No emails match." : "No emails yet. Ship a deliverable, send an invoice or post a message and it will appear here."}</Empty>
      ) : (
        <ul className="space-y-3">
          {emails.map((e) => (
            <li key={e.id} className="card">
              <details className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper-2">
                  <Badge tone={tone[e.status]}>{label[e.status]}</Badge>
                  <span className="min-w-0 flex-1 font-semibold">{e.subject}</span>
                  <span className="font-mono text-xs text-muted">to {e.to_email} · {ago(e.created_at)}</span>
                  <span className="font-mono text-xs text-muted group-open:rotate-90">▸</span>
                </summary>
                <div className="border-t-2 border-ink">
                  {e.error && <p className="border-b-2 border-ink bg-bad/10 px-4 py-2 font-mono text-xs text-bad">{e.error}</p>}
                  {/* Sandboxed with no permissions: the preview can't run scripts or navigate this page. */}
                  <iframe title={`Email: ${e.subject}`} srcDoc={e.body_html} sandbox="" className="h-[460px] w-full bg-paper" />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/admin/outbox" page={page} query={query} />
    </>
  );
}
