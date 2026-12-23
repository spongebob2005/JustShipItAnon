import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currency } from "@/lib/config";
import { publicProfile } from "@/lib/profiles";
import { BriefForm } from "./brief-form";

export const metadata: Metadata = { title: "Request a project", robots: { index: false } };

export default async function RequestPage({ params }: { params: Promise<{ handle: string }> }) {
  const found = await publicProfile((await params).handle);
  if (!found) notFound();
  if ("movedTo" in found) redirect(`/d/${found.movedTo}/request`);
  const p = found.profile;
  if (!p.taking) redirect(`/d/${p.handle}`);
  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto max-w-2xl px-5 py-12 [overflow-wrap:anywhere] sm:py-16">
        <p className="text-sm"><Link href={`/d/${p.handle}`} className="font-semibold underline underline-offset-2">← {p.name}</Link></p>
        <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl">Tell {p.name} about your project</h1>
        <p className="mt-3 text-ink-2">They have 14 days to accept or decline. If they accept, you follow the work here: progress, reviews, messages and invoices.</p>
        <div className="card mt-8 p-5 sm:p-7">
          <BriefForm handle={p.handle} developer={p.name} currency={currency()} />
        </div>
      </div>
    </section>
  );
}
