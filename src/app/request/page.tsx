import type { Metadata } from "next";
import Link from "next/link";
import { sendDraft } from "@/app/actions/requests";
import { AuthFrame } from "@/components/auth-frame";
import { StatefulForm, Submit } from "@/components/forms";
import { getUser, requireUser } from "@/lib/auth";
import { day, money } from "@/lib/format";
import { currentDraft, type Draft } from "@/lib/requests";

export const metadata: Metadata = { title: "Your request", robots: { index: false } };

/** After the brief: sign in or join if needed, then look it over and send it. */
export default async function RequestPage() {
  const signedIn = await getUser();
  // Someone with an unconfirmed address or a temporary password is sent to sort that out first.
  const user = signedIn && (await requireUser("portal"));
  const draft = await currentDraft(user?.id);
  if (!draft) {
    return (
      <AuthFrame title="Nothing to send" intro="Your request was already sent, or it's more than a day old.">
        <p className="mt-6 text-sm text-ink-2">
          {user ? <Link href="/portal" className="font-semibold underline underline-offset-2">Go to your portal</Link> : <Link href="/login" className="font-semibold underline underline-offset-2">Sign in</Link>}, or open the
          developer&apos;s page again to start a new one.
        </p>
      </AuthFrame>
    );
  }
  if (!user) {
    return (
      <AuthFrame title="One last step" intro={`${draft.developer_name} needs to know who's asking.`}>
        <BriefCard draft={draft} />
        <p className="mt-6"><Link href="/login?next=/request" className="btn btn-signal w-full py-3 text-base">Sign in to send it</Link></p>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Ready to send?" intro={`${draft.developer_name} will see this, with your name (${user.name}) and email (${user.email}).`}>
      <BriefCard draft={draft} />
      <StatefulForm action={sendDraft} className="mt-6 grid gap-3" submit={<Submit className="btn btn-signal w-full py-3 text-base" pendingText="Sending…">Send request</Submit>} />
    </AuthFrame>
  );
}

function BriefCard({ draft }: { draft: Draft }) {
  return (
    <div className="card mt-6 p-4 text-sm [overflow-wrap:anywhere]">
      <p className="text-base font-bold">{draft.name}</p>
      <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-line text-ink-2">{draft.details}</p>
      {(draft.budget_cents > 0 || draft.due_date) && (
        <p className="mt-3 border-t-2 border-line pt-2 font-semibold">
          {[draft.budget_cents > 0 && `Budget ${money(draft.budget_cents)}`, draft.due_date && `Needed by ${day(draft.due_date)}`].filter(Boolean).join(" · ")}
        </p>
      )}
    </div>
  );
}
