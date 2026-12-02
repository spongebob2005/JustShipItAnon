import Link from "next/link";
import {
  addMilestone,
  createInvoice,
  deleteDeliverable,
  deleteInvoice,
  deleteMilestone,
  deleteProject,
  postMessage,
  setInvoiceStatus,
  shipDeliverable,
  toggleMilestone,
  updateProject,
} from "@/app/actions/projects";
import { ago, day, deliverableStatus, invoiceCode, invoiceStatus, money, pct, projectCode, projectStatus } from "@/lib/format";
import { activityOf, deliverablesOf, invoicesOf, listClients, messagesOf, milestonesOf } from "@/lib/queries";
import { PROJECT_STATUSES, type ProjectRow, type User } from "@/lib/types";
import { ConfirmButton, Submit } from "./forms";
import { ReviewForm } from "./review-form";
import { Badge, Empty, Progress, Section } from "./ui";

export function ProjectView({ project: p, user }: { project: ProjectRow; user: User }) {
  const admin = user.role === "admin";
  const milestones = milestonesOf(p.id);
  const deliverables = deliverablesOf(p.id);
  const messages = messagesOf(p.id);
  const invoices = invoicesOf(p.id).filter((i) => admin || i.status !== "draft");
  const activity = activityOf(p.id);
  const progress = pct(p.milestones_done, p.milestones_total);
  const st = projectStatus[p.status];
  const nextMilestone = milestones.find((m) => !m.done);

  return (
    <div className="space-y-8">
      {/* ---------- header ---------- */}
      <div className="border-b-2 border-ink pb-6">
        <Link href={admin ? "/admin" : "/portal"} className="label hover:!text-signal">← All projects</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-sm font-semibold text-signal">{projectCode(p.id)}</p>
            <h1 className="display mt-1 text-3xl sm:text-5xl">{p.name}</h1>
            {p.summary && <p className="mt-3 max-w-2xl text-ink-2">{p.summary}</p>}
          </div>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-px border-2 border-ink bg-ink sm:grid-cols-4">
          {[
            ["Client", p.client_company ?? p.client_name],
            ["Started", day(p.start_date)],
            ["Target ship date", day(p.due_date)],
            ["Next stop", nextMilestone?.title ?? (p.milestones_total ? "All milestones done" : "—")],
          ].map(([k, v]) => (
            <div key={k} className="bg-card p-3">
              <dt className="label">{k}</dt>
              <dd className="mt-1 truncate font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex items-center gap-3">
          <Progress value={progress} />
          <span className="font-mono text-sm font-bold">{progress}%</span>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.6fr_1fr]">
        {/* ---------- main column ---------- */}
        <div className="space-y-8">
          <Section
            title="Deliverables"
            aside={p.awaiting_review > 0 ? <Badge tone="warn">{p.awaiting_review} awaiting review</Badge> : undefined}
          >
            {admin && (
              <details className="mb-5 border-2 border-ink bg-paper-2 open:bg-paper-2" open={deliverables.length === 0}>
                <summary className="cursor-pointer px-3 py-2 font-bold">📦 Ship a deliverable</summary>
                <form action={shipDeliverable} className="grid gap-3 border-t-2 border-ink p-3">
                  <input type="hidden" name="project_id" value={p.id} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="field">
                      <span className="label">Title (same title = new version)</span>
                      <input name="title" required className="input" list="deliverable-titles" placeholder="e.g. Staging build" />
                      <datalist id="deliverable-titles">
                        {[...new Set(deliverables.map((d) => d.title))].map((t) => <option key={t} value={t} />)}
                      </datalist>
                    </label>
                    <label className="field">
                      <span className="label">Link</span>
                      <input name="url" type="url" className="input" placeholder="https://" />
                    </label>
                  </div>
                  <label className="field">
                    <span className="label">Notes for the client</span>
                    <textarea name="notes" rows={3} className="input" placeholder="What changed, what to look at, how to test." />
                  </label>
                  <div><Submit pendingText="Shipping…">Ship it →</Submit></div>
                </form>
              </details>
            )}
            {deliverables.length === 0 ? (
              <Empty>Nothing shipped yet. The first drop will show up here.</Empty>
            ) : (
              <ul className="space-y-3">
                {deliverables.map((d) => {
                  const ds = deliverableStatus[d.status];
                  return (
                    <li key={d.id} className={`border-2 p-4 ${d.status === "in_review" ? "border-signal" : "border-ink"}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-bold">
                            {d.title} <span className="font-mono text-xs text-muted">v{d.version}</span>
                          </p>
                          <p className="label mt-0.5">Shipped {ago(d.created_at)}</p>
                        </div>
                        <Badge tone={ds.tone}>{ds.label}</Badge>
                      </div>
                      {d.notes && <p className="mt-3 whitespace-pre-line text-sm text-ink-2">{d.notes}</p>}
                      {d.url && (
                        <a href={d.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block break-all font-mono text-sm font-semibold text-info underline underline-offset-2">
                          {d.url} ↗
                        </a>
                      )}
                      {d.review_note && (
                        <p className={`mt-3 border-l-4 pl-3 text-sm ${d.status === "approved" ? "border-good" : "border-bad"}`}>
                          <span className="label block">Client note · {d.reviewed_at ? ago(d.reviewed_at) : ""}</span>
                          {d.review_note}
                        </p>
                      )}
                      {d.status === "in_review" && <ReviewForm id={d.id} asAdmin={admin} />}
                      {admin && (
                        <form action={deleteDeliverable} className="mt-2 text-right">
                          <input type="hidden" name="id" value={d.id} />
                          <ConfirmButton message={`Delete ${d.title} v${d.version}?`}>Delete</ConfirmButton>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title="Messages">
            {messages.length === 0 ? (
              <Empty>No messages yet.</Empty>
            ) : (
              <ul className="space-y-4">
                {messages.map((m) => {
                  const mine = m.user_id === user.id;
                  return (
                    <li key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
                      <div className={`max-w-[85%] border-2 border-ink px-3 py-2 ${mine ? "bg-ink text-paper" : "bg-paper"}`}>
                        <p className={`label mb-1 ${mine ? "!text-paper/60" : ""}`}>
                          {m.author_name} {m.author_role === "admin" && "· studio"} · {ago(m.created_at)}
                        </p>
                        <p className="whitespace-pre-line text-sm">{m.body}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <form action={postMessage} className="mt-5 flex flex-col gap-2 border-t-2 border-line pt-4 sm:flex-row">
              <input type="hidden" name="project_id" value={p.id} />
              <textarea name="body" required rows={2} className="input flex-1 !min-h-0" placeholder={admin ? "Message the client…" : "Message the team…"} />
              <Submit className="btn btn-ink self-end" pendingText="Sending…">Send</Submit>
            </form>
          </Section>
        </div>

        {/* ---------- side column ---------- */}
        <div className="space-y-8">
          <Section title="Milestones" aside={<span className="font-mono text-xs">{p.milestones_done}/{p.milestones_total}</span>}>
            {milestones.length === 0 ? (
              <Empty>No milestones yet.</Empty>
            ) : (
              <ol className="relative space-y-0">
                {milestones.map((m, i) => {
                  const current = !m.done && m.id === nextMilestone?.id;
                  return (
                    <li key={m.id} className="relative flex gap-3 pb-4 last:pb-0">
                      {i < milestones.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-0.5 bg-ink" aria-hidden />}
                      {admin ? (
                        <form action={toggleMilestone}>
                          <input type="hidden" name="id" value={m.id} />
                          <button
                            title={m.done ? "Mark not done" : "Mark done"}
                            className={`relative grid size-6 place-items-center border-2 border-ink text-xs font-bold ${m.done ? "bg-ink text-paper" : current ? "bg-signal text-white" : "bg-card"} hover:outline-2 hover:outline-signal`}
                          >
                            {m.done ? "✓" : ""}
                          </button>
                        </form>
                      ) : (
                        <span className={`relative grid size-6 shrink-0 place-items-center border-2 border-ink text-xs font-bold ${m.done ? "bg-ink text-paper" : current ? "bg-signal text-white" : "bg-card"}`}>
                          {m.done ? "✓" : ""}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-semibold ${m.done ? "text-muted line-through" : ""}`}>{m.title}</p>
                        <p className="label">{m.due_date ? `Due ${day(m.due_date)}` : "No date"}{current && " · current"}</p>
                      </div>
                      {admin && (
                        <form action={deleteMilestone}>
                          <input type="hidden" name="id" value={m.id} />
                          <ConfirmButton message={`Delete milestone "${m.title}"?`} className="text-xs text-muted hover:text-bad">✕</ConfirmButton>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            {admin && (
              <form action={addMilestone} className="mt-4 grid gap-2 border-t-2 border-line pt-4">
                <input type="hidden" name="project_id" value={p.id} />
                <input name="title" required className="input text-sm" placeholder="New milestone" />
                <div className="flex gap-2">
                  <input name="due_date" type="date" className="input text-sm" />
                  <Submit className="btn btn-sm" pendingText="…">Add</Submit>
                </div>
              </form>
            )}
          </Section>

          <Section title="Invoices">
            {invoices.length === 0 ? (
              <Empty>No invoices yet.</Empty>
            ) : (
              <ul className="divide-y-2 divide-line">
                {invoices.map((inv) => (
                  <li key={inv.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link href={`/invoices/${inv.id}`} className="font-semibold hover:text-signal">{inv.title}</Link>
                        <p className="label">{invoiceCode(inv.id, inv.created_at)} · {inv.status === "paid" ? `paid ${day(inv.paid_at)}` : inv.due_date ? `due ${day(inv.due_date)}` : "no due date"}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold">{money(inv.amount_cents)}</p>
                        <Badge tone={invoiceStatus[inv.status].tone}>{invoiceStatus[inv.status].label}</Badge>
                      </div>
                    </div>
                    {admin && (
                      <div className="mt-2 flex flex-wrap gap-2">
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
              <details className="mt-4 border-t-2 border-line pt-4">
                <summary className="cursor-pointer text-sm font-bold">+ New invoice</summary>
                <form action={createInvoice} className="mt-3 grid gap-2">
                  <input type="hidden" name="project_id" value={p.id} />
                  <input name="title" required className="input text-sm" placeholder="e.g. Deposit (50%)" />
                  <div className="grid grid-cols-2 gap-2">
                    <input name="amount" required inputMode="decimal" className="input text-sm" placeholder="Amount, e.g. 2500" />
                    <input name="due_date" type="date" className="input text-sm" />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="send" defaultChecked className="size-4 accent-[var(--signal)]" /> Send to client now
                  </label>
                  <div><Submit className="btn btn-sm btn-signal">Create invoice</Submit></div>
                </form>
              </details>
            )}
          </Section>

          <Section title="Activity">
            {activity.length === 0 ? (
              <Empty>No activity yet.</Empty>
            ) : (
              <ul className="space-y-3">
                {activity.map((a, i) => (
                  <li key={a.id} className="flex gap-3 text-sm">
                    <span className={`mt-1.5 size-2 shrink-0 ${i === 0 ? "bg-signal" : "bg-ink"}`} />
                    <div>
                      <p>{a.message}</p>
                      <p className="label">{a.actor_name ?? "System"} · {ago(a.created_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {admin && <AdminSettings project={p} />}
        </div>
      </div>
    </div>
  );
}

function AdminSettings({ project: p }: { project: ProjectRow }) {
  const clients = listClients();
  return (
    <Section title="Project settings">
      <form key={p.updated_at} action={updateProject} className="grid gap-3">
        <input type="hidden" name="id" value={p.id} />
        <label className="field">
          <span className="label">Name</span>
          <input name="name" defaultValue={p.name} required className="input text-sm" />
        </label>
        <label className="field">
          <span className="label">Summary</span>
          <textarea name="summary" defaultValue={p.summary ?? ""} rows={3} className="input text-sm" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="field">
            <span className="label">Status</span>
            <select name="status" defaultValue={p.status} className="input text-sm">
              {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{projectStatus[s].label}</option>)}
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
            <input name="start_date" type="date" defaultValue={p.start_date ?? ""} className="input text-sm" />
          </label>
          <label className="field">
            <span className="label">Target ship</span>
            <input name="due_date" type="date" defaultValue={p.due_date ?? ""} className="input text-sm" />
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
  );
}
