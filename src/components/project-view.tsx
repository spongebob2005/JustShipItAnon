import Link from "next/link";
import {
  addMilestone,
  createInvoice,
  deleteDeliverable,
  deleteInvoice,
  deleteMilestone,
  deleteProject,
  setInvoiceStatus,
  shipDeliverable,
  toggleMilestone,
  updateProject,
} from "@/app/actions/projects";
import { saveTemplate } from "@/app/actions/plans";
import { FIRST_DAY, LAST_DAY } from "@/lib/dates";
import { atLimit, isActive, planOf } from "@/lib/plans";
import { ago, day, deliverableStatus, invoiceCode, invoiceStatus, money, paymentLocked, pct, projectCode, projectStatus } from "@/lib/format";
import { activityOf, clientOptions, deliverablesOf, deliverableTitles, invoicesOf, messagesOf, milestonesOf } from "@/lib/queries";
import { PROJECT_STATUSES, type Area, type Invoice, type Milestone, type ProjectRow, type User } from "@/lib/types";
import { ConfirmButton, StatefulForm, Submit } from "./forms";
import { MessageForm } from "./message-form";
import { LimitNotice } from "./plan-notice";
import { ReviewForm } from "./review-form";
import { nowAndNext, ShipmentTrack } from "./shipment-track";
import { Badge, Empty, Section } from "./ui";

/** How many messages / deliverables a project page shows at first, and per "show older" click. */
const MESSAGES_STEP = 100;
const DELIVERABLES_STEP = 50;
const MAX_SHOWN = 5000;

type Shown = { tab?: string | string[]; messages?: string | string[]; deliverables?: string | string[] };

const TABS = ["overview", "deliverables", "messages", "invoices", "settings"] as const;
type Tab = (typeof TABS)[number];
const shownLimit = (v: string | string[] | undefined, step: number) =>
  Math.min(MAX_SHOWN, Math.max(step, Math.ceil((Number(Array.isArray(v) ? v[0] : v) || step) / step) * step));

/** One project, as its developer sees it in the studio (`admin` below) or its client in the portal. */
export async function ProjectView({ project: p, user, area, shown = {} }: { project: ProjectRow; user: User; area: Area; shown?: Shown }) {
  const admin = area === "studio";
  const base = `/${area}/projects/${p.id}`;
  const requested = (Array.isArray(shown.tab) ? shown.tab[0] : shown.tab) as Tab | undefined;
  const tab: Tab = requested && TABS.includes(requested) && (requested !== "settings" || admin) ? requested : "overview";
  const messageLimit = shownLimit(shown.messages, MESSAGES_STEP);
  const deliverableLimit = shownLimit(shown.deliverables, DELIVERABLES_STEP);
  const showMore = (key: "messages" | "deliverables", value: number) => {
    const params = new URLSearchParams({ tab: key });
    params.set(key, String(value));
    return `${base}?${params}#${key}`;
  };

  const [milestones, allInvoices, { total: messageCount }] = await Promise.all([milestonesOf(p.id), invoicesOf(p.id), messagesOf(p.id, 0)]);
  const invoices = allInvoices.filter((i) => admin || i.status !== "draft");
  const dueCount = invoices.filter((i) => i.status === "sent").length;
  const st = projectStatus[p.status];
  const { now, next, finished } = nowAndNext(milestones);

  const tabs: { id: Tab; label: string; count?: number; alert?: boolean }[] = [
    { id: "overview", label: "Overview" },
    { id: "deliverables", label: "Deliverables", count: p.awaiting_review || undefined, alert: p.awaiting_review > 0 },
    { id: "messages", label: "Messages", count: messageCount || undefined },
    { id: "invoices", label: "Invoices", count: dueCount || undefined, alert: dueCount > 0 && !admin },
    ...(admin ? [{ id: "settings" as const, label: "Settings" }] : []),
  ];

  return (
    <div>
      {/* ---------- header: where the project is on its route ---------- */}
      <header>
        <Link href={`/${area}`} className="text-sm font-semibold text-muted hover:text-signal-text">
          {admin ? "All projects" : "Overview"}
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-sm font-semibold text-signal-text">
              {projectCode(p.id)} · {admin ? `for ${p.client_company ?? p.client_name}` : `with ${p.developer_name}`}
            </p>
            <h1 className="display mt-1 text-3xl [overflow-wrap:anywhere] sm:text-4xl xl:text-5xl">{p.name}</h1>
            {p.summary && <p className="mt-3 max-w-2xl text-ink-2 [overflow-wrap:anywhere]">{p.summary}</p>}
          </div>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>

        <div className="mt-8 border-2 border-ink bg-card p-5 sm:p-6">
          {milestones.length > 0 ? (
            <ShipmentTrack stops={milestones} />
          ) : (
            <p className="text-sm text-muted">{admin ? "Add milestones in the overview below to draw the project's route." : "Your developer is planning the milestones for this project."}</p>
          )}
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t-2 border-line pt-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted">{finished ? "Status" : "Working on"}</dt>
              <dd className="font-semibold">{finished ? "All milestones done" : (now?.title ?? "Planning")}</dd>
            </div>
            <div>
              <dt className="text-muted">Then</dt>
              <dd className="font-semibold">{next?.title ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">Milestones</dt>
              <dd className="font-semibold">{p.milestones_done} of {p.milestones_total} done ({pct(p.milestones_done, p.milestones_total)}%)</dd>
            </div>
            <div>
              <dt className="text-muted">{p.status === "shipped" ? "Shipped" : "Target ship date"}</dt>
              <dd className="font-semibold">{day(p.due_date)}</dd>
            </div>
          </dl>
        </div>
      </header>

      {/* ---------- tabs ---------- */}
      <nav aria-label="Project sections" className="scroll-x relative mt-10 flex gap-1 border-b-2 border-ink">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={t.id === "overview" ? base : `${base}?tab=${t.id}`}
            scroll={false}
            aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-0.5 flex shrink-0 items-center gap-2 border-2 px-3 py-2 text-sm font-semibold sm:px-4 ${
              tab === t.id ? "border-ink border-b-paper" : "border-transparent text-ink-2 hover:text-signal-text"
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={`px-1.5 font-mono text-xs ${t.alert ? "bg-signal text-signal-ink" : "bg-paper-2 text-ink-2"}`}>{t.count}</span>
            )}
          </Link>
        ))}
      </nav>

      <div className="pt-8">
        {tab === "overview" && <OverviewTab project={p} admin={admin} milestones={milestones} invoices={invoices} base={base} />}
        {tab === "deliverables" && <DeliverablesTab project={p} admin={admin} limit={deliverableLimit} more={(n) => showMore("deliverables", n)} />}
        {tab === "messages" && <MessagesTab project={p} user={user} admin={admin} limit={messageLimit} more={(n) => showMore("messages", n)} />}
        {tab === "invoices" && <InvoicesTab project={p} admin={admin} invoices={invoices} />}
        {tab === "settings" && admin && <AdminSettings project={p} developerId={user.id} />}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- overview */

async function OverviewTab({
  project: p,
  admin,
  milestones,
  invoices,
  base,
}: {
  project: ProjectRow;
  admin: boolean;
  milestones: Milestone[];
  invoices: Invoice[];
  base: string;
}) {
  const [activity, { rows: latest }] = await Promise.all([activityOf(p.id), messagesOf(p.id, 3)]);
  const due = invoices.filter((i) => i.status === "sent");
  const current = milestones.find((m) => !m.done);

  return (
    <div className="grid gap-10 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-10">
        {!admin && (p.awaiting_review > 0 || due.length > 0) && (
          <section className="border-2 border-ink bg-card p-5 shadow-[5px_5px_0_var(--signal)]">
            <h2 className="font-bold">Needs you</h2>
            <ul className="mt-3 space-y-3 text-sm">
              {p.awaiting_review > 0 && (
                <li className="flex flex-wrap items-center justify-between gap-3">
                  <span>{p.awaiting_review} deliverable{p.awaiting_review > 1 ? "s are" : " is"} waiting for your review.</span>
                  <Link href={`${base}?tab=deliverables`} scroll={false} className="btn btn-signal btn-sm">Review</Link>
                </li>
              )}
              {due.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3">
                  <span>
                    {i.title}: <span className="font-mono font-bold">{money(i.amount_cents)}</span>
                    {i.due_date ? `, due ${day(i.due_date)}` : ""}
                  </span>
                  <Link href={`/invoices/${i.id}`} className="btn btn-ink btn-sm">Pay invoice</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Section title="Milestones" aside={<span className="font-mono text-xs">{p.milestones_done}/{p.milestones_total}</span>}>
          {milestones.length === 0 ? (
            <Empty>{admin ? "No milestones yet. Add the first one below." : "No milestones yet."}</Empty>
          ) : (
            <ol>
              {milestones.map((m, i) => {
                const isCurrent = m.id === current?.id;
                return (
                  <li key={m.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < milestones.length - 1 && <span className={`absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-0.5 ${m.done ? "bg-ink" : "bg-line"}`} aria-hidden />}
                    {admin ? (
                      <form action={toggleMilestone}>
                        <input type="hidden" name="id" value={m.id} />
                        <button
                          title={m.done ? "Mark not done" : "Mark done"}
                          aria-label={`${m.done ? "Mark not done" : "Mark done"}: ${m.title}`}
                          className={`relative grid size-6 place-items-center border-2 border-ink text-xs font-bold ${m.done ? "bg-ink text-paper" : isCurrent ? "bg-signal text-signal-ink" : "bg-card"} hover:outline-2 hover:outline-signal`}
                        >
                          {m.done ? "✓" : ""}
                        </button>
                      </form>
                    ) : (
                      <span className={`relative grid size-6 shrink-0 place-items-center border-2 border-ink text-xs font-bold ${m.done ? "bg-ink text-paper" : isCurrent ? "bg-signal text-signal-ink" : "bg-card"}`} aria-hidden>
                        {m.done ? "✓" : ""}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold ${m.done ? "text-muted" : ""}`}>
                        {m.title}
                        {isCurrent && <span className="ml-2 text-xs font-bold text-signal-text">In progress</span>}
                      </p>
                      <p className="text-xs text-muted">{m.done ? "Done" : m.due_date ? `Due ${day(m.due_date)}` : "No date yet"}</p>
                    </div>
                    {admin && (
                      <form action={deleteMilestone}>
                        <input type="hidden" name="id" value={m.id} />
                        <ConfirmButton message={`Delete milestone "${m.title}"?`} className="text-xs text-muted hover:text-bad">Remove</ConfirmButton>
                      </form>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {admin && (
            <form action={addMilestone} className="mt-4 flex flex-wrap gap-2 border-t-2 border-line pt-4">
              <input type="hidden" name="project_id" value={p.id} />
              <input name="title" required maxLength={200} className="input min-w-48 flex-1 text-sm" placeholder="New milestone" aria-label="New milestone" />
              <input name="due_date" type="date" min={FIRST_DAY} max={LAST_DAY} className="input w-auto text-sm" aria-label="Due date" />
              <Submit className="btn btn-sm" pendingText="Adding…">Add milestone</Submit>
            </form>
          )}
        </Section>

        <Section
          title="Latest messages"
          aside={<Link href={`${base}?tab=messages`} scroll={false} className="text-sm font-semibold underline underline-offset-2 hover:text-signal-text">All messages</Link>}
        >
          {latest.length === 0 ? (
            <Empty>No messages yet. <Link href={`${base}?tab=messages`} scroll={false} className="underline">Start the conversation</Link>.</Empty>
          ) : (
            <ul className="space-y-3">
              {latest.map((m) => (
                <li key={m.id} className="text-sm">
                  <p><span className="font-semibold">{m.author_name}</span> <span className="text-muted">{ago(m.created_at)}</span></p>
                  <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-ink-2 [overflow-wrap:anywhere]">{m.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <aside className="space-y-10">
        <Section title="Details">
          <dl className="space-y-3 text-sm">
            {[
              ["Client", p.client_company ? `${p.client_company} (${p.client_name})` : p.client_name],
              ["Started", day(p.start_date)],
              ["Target ship date", day(p.due_date)],
              ...(admin ? [["Budget", money(p.budget_cents)]] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
        <Section title="Activity">
          {activity.length === 0 ? (
            <Empty>No activity yet.</Empty>
          ) : (
            <ol className="border-l-2 border-ink">
              {activity.map((a, i) => (
                <li key={a.id} className="relative pb-4 pl-5 text-sm last:pb-0">
                  <span className={`absolute -left-[5px] top-1.5 size-2 ${i === 0 ? "bg-signal" : "bg-ink"}`} aria-hidden />
                  <p>{a.message}</p>
                  <p className="mt-0.5 text-xs text-muted">{a.actor_name ?? "System"}, {ago(a.created_at)}</p>
                </li>
              ))}
            </ol>
          )}
        </Section>
      </aside>
    </div>
  );
}

/* ---------------------------------------------------------------- deliverables */

async function DeliverablesTab({ project: p, admin, limit, more }: { project: ProjectRow; admin: boolean; limit: number; more: (n: number) => string }) {
  const [{ rows: deliverables, total }, titles] = await Promise.all([deliverablesOf(p.id, limit), admin ? deliverableTitles(p.id) : []]);
  return (
    <div id="deliverables" className="max-w-3xl scroll-mt-20">
      {admin && (
        <details className="mb-6 border-2 border-ink bg-paper-2" open={deliverables.length === 0}>
          <summary className="cursor-pointer px-4 py-3 font-bold">Ship a deliverable</summary>
          <form action={shipDeliverable} className="grid gap-3 border-t-2 border-ink p-4">
            <input type="hidden" name="project_id" value={p.id} />
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
              <label className="field">
                <span className="text-sm font-semibold">Title</span>
                <input name="title" required maxLength={200} className="input" list="deliverable-titles" placeholder="e.g. Staging build" />
                <span className="text-xs text-muted">Reuse a title to ship a new version of it.</span>
                <datalist id="deliverable-titles">
                  {titles.map((t) => <option key={t} value={t} />)}
                </datalist>
              </label>
              <label className="field">
                <span className="text-sm font-semibold">Link</span>
                <input name="url" type="url" className="input" placeholder="https://" />
              </label>
            </div>
            <label className="field">
              <span className="text-sm font-semibold">Notes for the client</span>
              <textarea name="notes" maxLength={4000} rows={3} className="input" placeholder="What changed, what to look at, how to test." />
            </label>
            <div><Submit pendingText="Shipping…">Ship to client</Submit></div>
          </form>
        </details>
      )}
      {deliverables.length === 0 ? (
        <Empty>{admin ? "Nothing shipped yet." : "Nothing to review yet. When your developer ships something for you to check, it appears here."}</Empty>
      ) : (
        <ul className="space-y-4">
          {deliverables.map((d) => {
            const ds = deliverableStatus[d.status];
            return (
              <li key={d.id} id={`deliverable-${d.id}`} className={`scroll-mt-20 border-2 bg-card p-5 ${d.status === "in_review" ? "border-signal shadow-[4px_4px_0_var(--signal)]" : "border-ink"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold">
                      {d.title} <span className="font-mono text-xs font-normal text-muted">v{d.version}</span>
                    </p>
                    <p className="text-xs text-muted">Shipped {ago(d.created_at)}</p>
                  </div>
                  <Badge tone={ds.tone}>{ds.label}</Badge>
                </div>
                {d.notes && <p className="mt-3 whitespace-pre-line text-sm text-ink-2 [overflow-wrap:anywhere]">{d.notes}</p>}
                {d.url && (
                  <a href={d.url} target="_blank" rel="noopener noreferrer" className="btn btn-sm mt-4 max-w-full">
                    <span className="truncate">Open {d.title}</span> ↗
                  </a>
                )}
                {d.review_note && (
                  <div className={`mt-4 border-l-4 pl-3 text-sm ${d.status === "approved" ? "border-good" : "border-bad"}`}>
                    <p className="text-xs text-muted">{admin ? "Client's note" : "Your note"}{d.reviewed_at ? `, ${ago(d.reviewed_at)}` : ""}</p>
                    <p className="mt-0.5 [overflow-wrap:anywhere]">{d.review_note}</p>
                  </div>
                )}
                {d.status === "in_review" && <ReviewForm id={d.id} asAdmin={admin} />}
                {admin && (
                  <form action={deleteDeliverable} className="mt-3 text-right">
                    <input type="hidden" name="id" value={d.id} />
                    <ConfirmButton message={`Delete ${d.title} v${d.version}?`}>Delete</ConfirmButton>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {total > deliverables.length && (
        <p className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t-2 border-line pt-3 text-sm text-muted">
          Showing the latest {deliverables.length} of {total.toLocaleString("en-US")} deliverables.
          <Link href={more(limit + DELIVERABLES_STEP)} scroll={false} className="btn btn-sm">
            Show {Math.min(DELIVERABLES_STEP, total - deliverables.length)} older
          </Link>
        </p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- messages */

async function MessagesTab({
  project: p,
  user,
  admin,
  limit,
  more,
}: {
  project: ProjectRow;
  user: User;
  admin: boolean;
  limit: number;
  more: (n: number) => string;
}) {
  const { rows: messages, total } = await messagesOf(p.id, limit);
  return (
    <div id="messages" className="max-w-3xl scroll-mt-20">
      {total > messages.length && (
        <p className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b-2 border-line pb-3 text-sm text-muted">
          Showing the latest {messages.length} of {total.toLocaleString("en-US")} messages.
          <Link href={more(limit + MESSAGES_STEP)} scroll={false} className="btn btn-sm">
            Show {Math.min(MESSAGES_STEP, total - messages.length)} older
          </Link>
        </p>
      )}
      {messages.length === 0 ? (
        <Empty>{admin ? "No messages yet." : "No messages yet. Ask your developer anything about the project here; they get an email."}</Empty>
      ) : (
        <ul className="space-y-4">
          {messages.map((m) => {
            const mine = m.user_id === user.id;
            return (
              <li key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
                <div className={`max-w-[85%] border-2 border-ink px-4 py-3 ${mine ? "bg-ink text-paper" : "bg-card"}`}>
                  <p className={`mb-1 text-xs ${mine ? "text-paper/75" : "text-muted"}`}>
                    <span className="font-semibold">{mine ? "You" : m.author_name}</span>
                    {!mine && m.author_is_developer ? " (developer)" : ""}, {ago(m.created_at)}
                  </p>
                  <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{m.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <MessageForm projectId={p.id} placeholder={admin ? "Message the client…" : "Message your developer…"} />
    </div>
  );
}

/* ---------------------------------------------------------------- invoices */

function InvoicesTab({ project: p, admin, invoices }: { project: ProjectRow; admin: boolean; invoices: Invoice[] }) {
  const paid = invoices.filter((i) => i.status === "paid").reduce((n, i) => n + i.amount_cents, 0);
  const open = invoices.filter((i) => i.status === "sent").reduce((n, i) => n + i.amount_cents, 0);
  return (
    <div className="max-w-3xl">
      {invoices.length > 0 && (
        <p className="mb-5 text-sm text-ink-2">
          <span className="font-mono font-bold text-ink">{money(paid)}</span> paid
          {open > 0 && <>, <span className="font-mono font-bold text-signal-text">{money(open)}</span> to pay</>}.
        </p>
      )}
      {invoices.length === 0 ? (
        <Empty>No invoices for this project yet.</Empty>
      ) : (
        <ul className="divide-y-2 divide-line border-2 border-ink bg-card">
          {invoices.map((inv) => (
            <li key={inv.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/invoices/${inv.id}`} className="font-semibold hover:text-signal-text">{inv.title}</Link>
                  <p className="text-xs text-muted">
                    {invoiceCode(inv.id, inv.created_at)}, {inv.status === "paid" ? `paid ${day(inv.paid_at)}` : inv.due_date ? `due ${day(inv.due_date)}` : "no due date"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold">{money(inv.amount_cents)}</span>
                  <Badge tone={invoiceStatus[inv.status].tone}>{invoiceStatus[inv.status].label}</Badge>
                  {!admin && inv.status === "sent" && <Link href={`/invoices/${inv.id}`} className="btn btn-ink btn-sm">Pay invoice</Link>}
                </div>
              </div>
              {admin && paymentLocked(inv) && (
                <p className="mt-3 text-xs text-muted">Paid online, so it can&apos;t be changed or deleted. Refunds are made in the Dodo dashboard.</p>
              )}
              {admin && !paymentLocked(inv) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {inv.status !== "sent" && (
                    <form action={setInvoiceStatus}>
                      <input type="hidden" name="id" value={inv.id} />
                      <input type="hidden" name="status" value="sent" />
                      <button className="btn btn-sm">{inv.status === "paid" ? "Mark unpaid" : "Send"}</button>
                    </form>
                  )}
                  {inv.status !== "paid" && (
                    <form action={setInvoiceStatus}>
                      <input type="hidden" name="id" value={inv.id} />
                      <input type="hidden" name="status" value="paid" />
                      <button className="btn btn-sm btn-signal">Mark paid</button>
                    </form>
                  )}
                  <form action={deleteInvoice}>
                    <input type="hidden" name="id" value={inv.id} />
                    <ConfirmButton message={`Delete invoice "${inv.title}"?`}>Delete</ConfirmButton>
                  </form>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {admin && (
        <details className="mt-6 border-2 border-ink bg-paper-2">
          <summary className="cursor-pointer px-4 py-3 font-bold">New invoice</summary>
          <form action={createInvoice} className="grid gap-3 border-t-2 border-ink p-4">
            <input type="hidden" name="project_id" value={p.id} />
            <label className="field">
              <span className="text-sm font-semibold">Title</span>
              <input name="title" required maxLength={200} className="input text-sm" placeholder="e.g. Deposit (50%)" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field">
                <span className="text-sm font-semibold">Amount</span>
                <input name="amount" required inputMode="decimal" className="input text-sm" placeholder="2500" />
              </label>
              <label className="field">
                <span className="text-sm font-semibold">Due date</span>
                <input name="due_date" type="date" min={FIRST_DAY} max={LAST_DAY} className="input text-sm" />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="send" defaultChecked className="size-4 accent-[var(--signal)]" /> Send to client now
            </label>
            <div><Submit className="btn btn-sm btn-signal">Create invoice</Submit></div>
          </form>
        </details>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- settings (studio only) */

async function AdminSettings({ project: p, developerId }: { project: ProjectRow; developerId: number }) {
  const [clients, plan] = await Promise.all([clientOptions(developerId), planOf(developerId)]);
  // At the Free limit, a project that isn't active can't be reopened; an active one can still move about.
  const full = !isActive(p.status) && atLimit(plan);
  const statuses = full ? PROJECT_STATUSES.filter((s) => !isActive(s)) : PROJECT_STATUSES;
  return (
    <>
    {full && <LimitNotice />}
    <Section title="Project settings" className="max-w-2xl">
      <form key={p.updated_at} action={updateProject} className="grid gap-3">
        <input type="hidden" name="id" value={p.id} />
        <label className="field">
          <span className="label">Name</span>
          <input name="name" defaultValue={p.name} required minLength={2} maxLength={160} className="input text-sm" />
        </label>
        <label className="field">
          <span className="label">Summary</span>
          <textarea name="summary" maxLength={4000} defaultValue={p.summary ?? ""} rows={3} className="input text-sm" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="field">
            <span className="label">Status</span>
            <select name="status" defaultValue={p.status} className="input text-sm">
              {statuses.map((s) => <option key={s} value={s}>{projectStatus[s].label}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Client</span>
            <select name="client_id" defaultValue={p.client_id} className="input text-sm">
              {clients.map((c) => <option key={c.id} value={c.id}>{c.company ? `${c.company} (${c.name})` : c.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">Start</span>
            <input name="start_date" type="date" min={FIRST_DAY} max={LAST_DAY} defaultValue={p.start_date ?? ""} className="input text-sm" />
          </label>
          <label className="field">
            <span className="label">Target ship</span>
            <input name="due_date" type="date" min={FIRST_DAY} max={LAST_DAY} defaultValue={p.due_date ?? ""} className="input text-sm" />
          </label>
        </div>
        <label className="field">
          <span className="label">Budget</span>
          <input name="budget" defaultValue={(p.budget_cents / 100).toString()} inputMode="decimal" className="input text-sm" />
        </label>
        <div><Submit className="btn btn-sm btn-ink">Save changes</Submit></div>
      </form>
      <form action={deleteProject} className="mt-4 border-t-2 border-line pt-3">
        <input type="hidden" name="id" value={p.id} />
        <ConfirmButton message={`Delete "${p.name}" and everything in it? This can't be undone.`} className="text-sm font-semibold text-bad underline">
          Delete project
        </ConfirmButton>
      </form>
    </Section>
    {plan.pro && (
      <Section title="Save as template" className="mt-6 max-w-2xl">
        <StatefulForm action={saveTemplate} hidden={{ project_id: p.id }} submit={<Submit className="btn btn-sm" pendingText="Saving…">Save template</Submit>}>
          <p className="text-sm text-ink-2">Keeps this project&apos;s summary and milestones to start new projects from. Dates, budget and client aren&apos;t included.</p>
          <label className="field">
            <span className="label">Template name</span>
            <input name="name" required maxLength={120} className="input text-sm" placeholder="e.g. Landing page" />
          </label>
        </StatefulForm>
      </Section>
    )}
    </>
  );
}
