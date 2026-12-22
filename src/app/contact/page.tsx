import type { Metadata } from "next";
import { confirmContactEmail } from "@/app/actions/invoice-details";
import { AuthFrame } from "@/components/auth-frame";
import { StatefulForm, Submit } from "@/components/forms";
import { contactLinkIsLive } from "@/lib/contact-email";

export const metadata: Metadata = { title: "Confirm your contact email" };

/** Opened from the link sent to a new contact email. A button confirms, so a mail scanner opening the link doesn't. */
export default async function ContactPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  if (!(await contactLinkIsLive(token))) {
    return (
      <AuthFrame title="Link expired" intro="This link has expired or was already used.">
        <p className="mt-6 text-sm text-ink-2">Save the address again in Account → Invoice details to get a new link. Each one works once, for 24 hours.</p>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Confirm this address" intro="It will show on the developer's invoices, and their clients' replies will come here.">
      <StatefulForm
        action={confirmContactEmail}
        hidden={{ token }}
        className="mt-8 grid gap-3"
        submit={<Submit className="btn btn-signal w-full py-3 text-base" pendingText="Confirming…">Confirm this address</Submit>}
      />
    </AuthFrame>
  );
}
