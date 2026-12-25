import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal-page";
import { OfferTerms } from "@/components/offer-terms";
import { site } from "@/content/site";
import { plansEnabled } from "@/lib/config";
import { FREE_ACTIVE_PROJECTS, PRO_PRICE } from "@/lib/plans";

export const metadata: Metadata = { title: "Terms" };

const CONTACT = site.email;
const mail = <a href={`mailto:${CONTACT}`} className="font-semibold underline hover:text-signal-text">{CONTACT}</a>;

/** The "Price" section once paid plans are on; until then the one in `sections` holds. */
const priceWithPlans = (
  <>
    <p>
      Clients use {site.name} for free. Developers can use the Free plan, with up to {FREE_ACTIVE_PROJECTS} active projects at
      once, or subscribe to Pro for {PRO_PRICE} a month plus any tax. Developers who joined before paid plans keep unlimited
      projects for free.
    </p>
    <OfferTerms />
    <p className="mt-3">
      Pro is sold by Dodo Payments, which handles the payment and tax. It renews every month until you cancel, which you can do
      any time from Account → Plan. When Pro ends, your projects and invoices stay; you just can&apos;t start or reopen a
      project while you&apos;re at the Free limit. If the price changes, we&apos;ll email you before it applies to you. See the{" "}
      <Link href="/refunds" className="font-semibold underline hover:text-signal-text">refund policy</Link>. We will never take a share of the money clients pay developers.
    </p>
  </>
);

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "What this is",
    body: (
      <p>
        {site.name} is a tool freelance developers use to run projects with their clients: milestones, deliverables, reviews,
        messages and invoices. We provide the tool. We aren&apos;t a party to the work, the agreement or the payments between a
        developer and a client.
      </p>
    ),
  },
  {
    title: "Your account",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>Give your real name and an email address you control, and keep your password to yourself.</li>
        <li>One person per account. You&apos;re responsible for what happens under yours.</li>
        <li>You must be old enough to enter a contract where you live.</li>
      </ul>
    ),
  },
  {
    title: "If you're a developer",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>Invite only people you work with, and only with their agreement.</li>
        <li>
          If you make your page public, keep it true and yours: your own work, skills and prices. No false claims, nobody
          else&apos;s work or name, no contact details of other people, and nothing under Fair use below. We may take a page down.
        </li>
        <li>
          What you promise, deliver and charge is between you and your client: scope, deadlines, quality, invoices, taxes and
          refunds are yours to handle.
        </li>
        <li>Clients pay you directly. {site.name} doesn&apos;t hold, process or take a cut of project money.</li>
      </ul>
    ),
  },
  {
    title: "If you're a client",
    body: (
      <>
        <p>
          You join from a developer&apos;s page or an invite. Developers write their own pages, and we don&apos;t check or
          recommend them: look at their work and agree on the scope, price and dates before you start.
        </p>
        <p className="mt-3">
          A project request isn&apos;t a contract. If the developer accepts, your agreement about the work is with them, not with
          us. If something goes wrong with a project, raise it with them first.
        </p>
      </>
    ),
  },
  {
    title: "Fair use",
    body: (
      <>
        <p>Don&apos;t use {site.name} to:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>break the law, or share anything you don&apos;t have the right to share;</li>
          <li>send spam, malware or phishing, or pretend to be someone else;</li>
          <li>harass anyone;</li>
          <li>get at accounts or data that aren&apos;t yours, or overload or probe the site.</li>
        </ul>
        <p>
          If you see a developer page that breaks these rules, use &ldquo;Report this page&rdquo; at the bottom of it. Developers can
          report a project request the same way. A person looks at every report.
        </p>
        <p>
          We may take a page down, or suspend an account or close it, without notice when needed to protect others. We&apos;ll tell
          you why. If you think we got it wrong, email {mail} and we&apos;ll look again. While an account is suspended, the
          people it worked with can still see their shared projects and invoices.
        </p>
      </>
    ),
  },
  {
    title: "Your content",
    body: (
      <p>
        What you put in (messages, files, links, invoices) stays yours. You let us store it and show it to the people on that
        project, only so the site can work. See the <Link href="/privacy" className="font-semibold underline hover:text-signal-text">privacy notice</Link>{" "}
        for the details.
      </p>
    ),
  },
  {
    title: "Price",
    body: (
      <p>
        {site.name} is free while we&apos;re getting started. A paid plan for developers, Pro, is opening soon at {PRO_PRICE} a
        month plus any tax, with this <Link href="/refunds" className="font-semibold underline hover:text-signal-text">refund policy</Link>. We&apos;ll email you before it opens,
        and nothing you already use will start costing money without your say-so. We will never
        take a share of the money clients pay developers.
      </p>
    ),
  },
  {
    title: "No guarantees",
    body: (
      <p>
        We work to keep {site.name} running and your data safe, but the site is provided as it is, without promises that it
        will always be available or free of mistakes. Keep your own copies of anything important. As far as the law allows,
        we aren&apos;t liable for indirect losses, lost profits or disputes between developers and clients.
      </p>
    ),
  },
  {
    title: "Leaving",
    body: (
      <p>
        You can stop using {site.name} at any time; email {mail} and we&apos;ll delete your account. We may close accounts
        that break these terms.
      </p>
    ),
  },
  {
    title: "Changes",
    body: <p>If these terms change, we&apos;ll update this page and the date at the top, and email you about anything major before it applies.</p>,
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      updated={"25 December 2026"}
      title="Terms of"
      accent="use."
      lead={<>The rules for using {site.name}, in plain words. Questions? Email {mail}.</>}
      sections={plansEnabled() ? sections.map((s) => (s.title === "Price" ? { ...s, body: priceWithPlans } : s)) : sections}
    />
  );
}
