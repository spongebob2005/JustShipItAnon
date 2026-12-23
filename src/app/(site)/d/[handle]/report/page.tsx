import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { publicProfile } from "@/lib/profiles";
import { PAGE_REASONS } from "@/lib/reports";
import { ReportForm } from "./report-form";

export const metadata: Metadata = { title: "Report a page", robots: { index: false } };

export default async function ReportPage({ params }: { params: Promise<{ handle: string }> }) {
  const found = await publicProfile((await params).handle);
  if (!found) notFound();
  if ("movedTo" in found) redirect(`/d/${found.movedTo}/report`);
  const p = found.profile;
  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto max-w-2xl px-5 py-12 [overflow-wrap:anywhere] sm:py-16">
        <p className="text-sm"><Link href={`/d/${p.handle}`} className="font-semibold underline underline-offset-2">← {p.name}</Link></p>
        <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl">Report {p.name}&apos;s page</h1>
        <p className="mt-3 text-ink-2">Tell us what&apos;s wrong and we&apos;ll look at it. We don&apos;t tell {p.name} who sent the report.</p>
        <div className="card mt-8 p-5 sm:p-7">
          <ReportForm handle={p.handle} reasons={PAGE_REASONS} email={(await getUser())?.email ?? ""} />
        </div>
      </div>
    </section>
  );
}
