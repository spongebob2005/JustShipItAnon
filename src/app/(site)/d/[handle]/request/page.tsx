import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { currency } from "@/lib/config";
import { earliestToday } from "@/lib/dates";
import { publicProfile } from "@/lib/profiles";
import { lastBrief } from "@/lib/requests";
import { BriefForm } from "./brief-form";

export const metadata: Metadata = { title: "Request a project", robots: { index: false } };

export default async function RequestPage({ params, searchParams }: { params: Promise<{ handle: string }>; searchParams: Promise<{ from?: string }> }) {
  const found = await publicProfile((await params).handle);
  if (!found) notFound();
  if ("movedTo" in found) redirect(`/d/${found.movedTo}/request`);
  const p = found.profile;
  if (!p.taking) redirect(`/d/${p.handle}`);
  const user = await getUser();
  const last = user && (await lastBrief(user.id));
  const reuse = (await searchParams).from === "last" && last;
  const from = earliestToday();
  const start = reuse
    ? { name: reuse.name, details: reuse.details, budget: reuse.budget_cents ? String(reuse.budget_cents / 100) : "", due_date: reuse.due_date && reuse.due_date >= from ? reuse.due_date : "" }
    : undefined;
  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto max-w-2xl px-5 py-12 [overflow-wrap:anywhere] sm:py-16">
        <p className="text-sm"><Link href={`/d/${p.handle}`} className="font-semibold underline underline-offset-2">← {p.name}</Link></p>
        <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl">Tell {p.name} about your project</h1>
        <p className="mt-3 text-ink-2">They have 14 days to accept or decline. If they accept, you follow the work here: progress, reviews, messages and invoices.</p>
        <div className="card mt-8 p-5 sm:p-7">
          {last && !reuse && (
            <p className="mb-5 border-b-2 border-line pb-4 text-sm">
              <Link href={`/d/${p.handle}/request?from=last`} className="font-semibold underline underline-offset-2 hover:text-signal-text">Use my last brief</Link>
              <span className="text-muted">: {last.name}</span>
            </p>
          )}
          {/* Keyed so the fields fill in when "Use my last brief" is followed without a full page load. */}
          <BriefForm key={reuse ? "last" : "new"} handle={p.handle} developer={p.name} currency={currency()} from={from} start={start} />
        </div>
      </div>
    </section>
  );
}
