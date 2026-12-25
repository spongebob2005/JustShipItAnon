import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { OfferTerms } from "@/components/offer-terms";
import { site } from "@/content/site";
import { PRO_PRICE } from "@/lib/plans";

export const metadata: Metadata = { title: "Refund policy" };

const mail = <a href={`mailto:${site.email}`} className="font-semibold underline hover:text-signal-text">{site.email}</a>;

/** Public whether or not Pro is on sale: Dodo reviews this page before it allows live payments. */
const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "14-day refund",
    body: (
      <p>
        If Pro isn&apos;t for you, ask within 14 days of your first payment and we&apos;ll refund it in full. You don&apos;t have
        to give a reason. Your account then goes back to the Free plan, and your projects and invoices stay.
      </p>
    ),
  },
  {
    title: "How to ask",
    body: (
      <p>
        Email {mail} from the address on your account. The refund is made by Dodo Payments, which sells Pro for us, to the card or
        payment method you paid with. How long it takes to show up depends on your bank.
      </p>
    ),
  },
  {
    title: "Cancelling",
    body: (
      <>
        <p>
          Pro costs {PRO_PRICE} a month plus any tax, and renews every month until you cancel. Cancel any time from Account → Plan →
          Card, receipts and cancelling. Choose to cancel on the next billing date and you keep Pro until then, with nothing more to
          pay. Cancel immediately and Pro ends straight away.
        </p>
        <OfferTerms />
      </>
    ),
  },
  {
    title: "After 14 days",
    body: (
      <p>
        Later payments and part-used months aren&apos;t refunded, except where the law says otherwise. If you were charged by
        mistake, or charged twice, tell us and we&apos;ll put it right whenever it happened.
      </p>
    ),
  },
  {
    title: "Payments between developers and clients",
    body: (
      <p>
        This page covers only the Pro plan. Clients pay their developer directly, so a refund for project work is between the two
        of them.
      </p>
    ),
  },
];

export default function RefundsPage() {
  return (
    <LegalPage
      updated="25 December 2026"
      title="Refund"
      accent="policy."
      lead={<>What happens if you change your mind about Pro. Questions? Email {mail}.</>}
      sections={sections}
    />
  );
}
