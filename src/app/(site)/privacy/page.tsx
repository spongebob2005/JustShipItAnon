import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { site } from "@/content/site";
import { plansEnabled } from "@/lib/config";

export const metadata: Metadata = { title: "Privacy notice" };

const CONTACT = site.email;
const mail = <a href={`mailto:${CONTACT}`} className="font-semibold underline hover:text-signal-text">{CONTACT}</a>;

/** Only while paid plans are on: before that, Dodo gets nothing from us. */
function DodoPayments() {
  if (!plansEnabled()) return null;
  return (
    <li>
      <strong>Dodo Payments</strong> sells the Pro plan to developers who upgrade. It gets their name and email from us and their
      card and billing details from them; we only keep whether the subscription is active and when it renews.
    </li>
  );
}

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "Who's who",
    body: (
      <>
        <p>
          {site.name} is a tool freelance developers use to run projects with their clients. We run the tool. Each developer
          decides what goes into their projects and who they invite, and is responsible for that work and for how they treat
          their own clients&apos; information.
        </p>
      </>
    ),
  },
  {
    title: "What we collect",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Your account:</strong> name, email, company (if given) and a password, which we keep only as a one-way hash.
          We never see your actual password. Developers can add a business name, a contact email, an address, a tax ID and
          payment details to show on their invoices.
        </li>
        <li>
          <strong>When a developer invites you:</strong> the name and email they entered, so we can send the invite.
        </li>
        <li>
          <strong>Your projects:</strong> milestones, deliverables and their reviews, messages, activity and invoices.
        </li>
        <li>
          <strong>If you sign in with Google:</strong> your Google account&apos;s email address and its account ID, so we can
          recognise you next time. We don&apos;t get your Google password, contacts, files or anything else.
        </li>
        <li>
          <strong>To keep accounts safe:</strong> your IP address, briefly, to limit how often sign-ins and forms can be tried
          (these records expire on their own), and a record of the browsers you&apos;ve signed in from.
        </li>
      </ul>
    ),
  },
  {
    title: "Who can see what",
    body: (
      <p>
        A project is visible to its developer and its client, and to nobody else on {site.name}. A developer sees the name,
        email and company of the clients they invited, and nothing about any other work those clients do here.
      </p>
    ),
  },
  {
    title: "Cookies",
    body: (
      <p>
        Only the cookies the site needs to work: one that keeps you signed in, short-lived ones used during a sign-in, one
        that recognises a browser you&apos;ve signed in from before, and one that remembers your light or dark theme. No
        advertising or tracking cookies, and no analytics.
      </p>
    ),
  },
  {
    title: "What we use it for",
    body: (
      <p>
        To run your account and projects, send the emails the site sends (confirmations, invites, updates, invoices), and keep
        the site secure. We don&apos;t sell your data, share it with advertisers, or use it for anything else.
      </p>
    ),
  },
  {
    title: "Who else handles it",
    body: (
      <>
        <p>A few services run parts of the site for us and handle data only to do that:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong>Vercel</strong> hosts the website.</li>
          <li><strong>Turso</strong> hosts the database.</li>
          <li><strong>Brevo</strong> delivers our emails.</li>
          <li><strong>Google</strong> confirms who you are if you choose &ldquo;Continue with Google&rdquo;.</li>
          <DodoPayments />
        </ul>
        <p>
          Clients pay developers directly, through the payment link or details each developer gives. We don&apos;t handle or
          see those payments.
        </p>
      </>
    ),
  },
  {
    title: "How long we keep it",
    body: (
      <p>
        Account and project data stays while your account is open, so project history and invoices remain available to both
        sides. Ask us and we&apos;ll delete your account. Projects you shared with someone else stay visible to them until
        they delete them, because they hold their own records of that work.
      </p>
    ),
  },
  {
    title: "Your choices",
    body: (
      <p>
        You can ask us what we hold about you, correct it, or have it deleted, by emailing {mail}. You can also change your
        details and disconnect Google on your Account page, or remove {site.name}&apos;s access from your Google account
        settings.
      </p>
    ),
  },
  {
    title: "Changes",
    body: <p>If this notice changes, we&apos;ll update this page and the date at the top, and email you about anything major.</p>,
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      updated={plansEnabled() ? "22 December 2026" : "21 December 2026"}
      title="Privacy"
      accent="notice."
      lead={<>{site.name} keeps only what it needs to run your account and projects. Here&apos;s what that is, why, and who else touches it.</>}
      sections={sections}
    />
  );
}
