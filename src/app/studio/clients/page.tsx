import type { Metadata } from "next";
import Link from "next/link";
import { cancelInvite, inviteClient, resendInvite } from "@/app/actions/invites";
import { ConfirmButton, StatefulForm, Submit } from "@/components/forms";
import { Empty, PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ago, day } from "@/lib/format";
import { clientsOf, waitingInvitesOf } from "@/lib/invites";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage() {
  const dev = await requireUser("studio");
  const [clients, invites] = await Promise.all([clientsOf(dev.id), waitingInvitesOf(dev.id)]);

  return (
    <>
      <PageHeader kicker="Your people" title="Clients" />
      <div className="grid items-start gap-8 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          <Section title={`Clients (${clients.length})`}>
            {clients.length === 0 ? (
              <Empty>No clients yet. Invite one: they get an email to set up their account and follow your projects.</Empty>
            ) : (
              <div className="scroll-x">
                <table className="table">
                  <thead>
                    <tr><th>Client</th><th className="max-sm:hidden">Projects</th><th className="max-sm:hidden">Since</th><th><span className="sr-only">Start a project</span></th></tr>
                  </thead>
                  <tbody>
                    {clients.map((c) => (
                      <tr key={c.id}>
                        <td className="[overflow-wrap:anywhere]">
                          <p className="font-semibold">{c.company ? `${c.company} (${c.name})` : c.name}</p>
                          <p className="text-sm text-muted">{c.email}</p>
                        </td>
                        <td className="max-sm:hidden">{c.projects}</td>
                        <td className="whitespace-nowrap max-sm:hidden">{day(c.since)}</td>
                        <td className="text-right">
                          <Link href={`/studio/projects/new?client=${c.id}`} className="btn btn-sm">New project</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {invites.length > 0 && (
            <Section title={`Invited (${invites.length})`}>
              <ul className="divide-y-2 divide-line">
                {invites.map((i) => (
                  <li key={i.email} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{i.name}</p>
                      <p className="text-sm text-muted [overflow-wrap:anywhere]">{i.email} · sent {ago(i.created_at)} · works until {day(i.expires_at)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatefulForm action={resendInvite} hidden={{ email: i.email }} className="flex items-center gap-2" submit={<Submit className="btn btn-sm" pendingText="Sending…">Resend</Submit>} />
                      <form action={cancelInvite}>
                        <input type="hidden" name="email" value={i.email} />
                        <ConfirmButton message={`Cancel the invite to ${i.email}? Its link stops working.`}>Cancel</ConfirmButton>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <Section title="Invite a client">
          <StatefulForm action={inviteClient} className="grid gap-3" submit={<Submit pendingText="Sending…">Send invite</Submit>}>
            <label className="field">
              <span className="label">Their name</span>
              <input name="name" required maxLength={120} className="input" />
            </label>
            <label className="field">
              <span className="label">Their email</span>
              <input name="email" type="email" required maxLength={200} className="input" />
            </label>
            <p className="text-xs text-muted">
              They get an email with a link that works for 7 days. Until they accept, you see only what you typed here.
            </p>
          </StatefulForm>
        </Section>
      </div>
    </>
  );
}
