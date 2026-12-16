import type { Metadata } from "next";
import { site } from "@/content/site";

export const metadata: Metadata = { title: "Privacy policy" };

const CONTACT = "justshipitanon-support@googlegroups.com";
const UPDATED = "16 December 2026";

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "What we collect",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>When you send a project brief:</strong> your name, email, company (if given) and what you tell us about the
          project, budget and timeline.
        </li>
        <li>
          <strong>When we make you a client account:</strong> your name, email, company and a password, which we store only as
          a one-way hash. We never see your actual password.
        </li>
        <li>
          <strong>While you use the portal:</strong> your projects, messages, reviews, the work we deliver and invoices.
        </li>
        <li>
          <strong>If you sign in with Google:</strong> your Google account&apos;s email address and its account ID, so we can
          recognise you next time. We don&apos;t get your Google password, contacts, files or anything else.
        </li>
        <li>
          <strong>To stop abuse:</strong> your IP address, briefly, to limit how often sign-ins and forms can be tried. These
          records expire on their own after a short time.
        </li>
      </ul>
    ),
  },
  {
    title: "Cookies",
    body: (
      <p>
        We use only the cookies the site needs to work: one that keeps you signed in, a short-lived one used during a sign-in,
        and one that remembers whether you picked the light or dark theme. No advertising or tracking cookies, and no
        analytics.
      </p>
    ),
  },
  {
    title: "What we use it for",
    body: (
      <p>
        To reply to your brief, run your project, send you updates and invoices, take payment, and keep the site secure.
        We don&apos;t sell your data, share it with advertisers, or use it for anything else.
      </p>
    ),
  },
  {
    title: "Who else handles it",
    body: (
      <>
        <p>A few services run parts of the site for us and handle data only to do that:</p>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li><strong>Vercel</strong> hosts the website.</li>
          <li><strong>Turso</strong> hosts the database.</li>
          <li><strong>Google</strong> confirms who you are if you choose &ldquo;Continue with Google&rdquo;.</li>
          <li>
            <strong>Dodo Payments</strong> processes card payments for invoices. Your card details go straight to them and
            never reach our servers.
          </li>
          <li><strong>Resend</strong> delivers our emails.</li>
        </ul>
      </>
    ),
  },
  {
    title: "How long we keep it",
    body: (
      <p>
        Account and project data stays while you&apos;re a client, so your project history and invoices remain available.
        Briefs that don&apos;t turn into projects can be deleted on request. Ask us and we&apos;ll delete your account and
        data, except invoice records we&apos;re required to keep.
      </p>
    ),
  },
  {
    title: "Your choices",
    body: (
      <p>
        You can ask us what we hold about you, correct it, or have it deleted, by emailing{" "}
        <a href={`mailto:${CONTACT}`} className="font-semibold underline hover:text-signal">{CONTACT}</a>. You can also
        disconnect Google on your Account page, or remove {site.name}&apos;s access from your Google account settings.
      </p>
    ),
  },
  {
    title: "Changes",
    body: <p>If this policy changes, we&apos;ll update this page and the date at the top.</p>,
  },
];

export default function PrivacyPage() {
  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto max-w-3xl px-5 py-16 lg:py-24">
        <p className="label mb-4">{"// "}Last updated {UPDATED}</p>
        <h1 className="display text-5xl sm:text-6xl">
          Privacy <span className="text-signal">policy.</span>
        </h1>
        <p className="mt-6 text-lg text-ink-2">
          {site.name} keeps only what it needs to run your project. Here&apos;s what that is, why, and who else touches it.
        </p>
        <div className="mt-12 space-y-10">
          {sections.map((s) => (
            <div key={s.title} className="border-2 border-ink bg-card p-6">
              <h2 className="mb-3 text-xl font-bold">{s.title}</h2>
              <div className="text-ink-2">{s.body}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
