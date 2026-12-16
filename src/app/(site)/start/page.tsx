import type { Metadata } from "next";
import { site } from "@/content/site";
import { BriefForm } from "./brief-form";

export const metadata: Metadata = { title: "Start a project" };

export default function StartPage() {
  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 grid-cols-1 lg:grid-cols-[1fr_1.4fr] lg:py-24">
        <div>
          <p className="label mb-4">{"// "}Booking form</p>
          <h1 className="display text-4xl min-[22.5rem]:text-5xl sm:text-6xl">
            Book a <span className="text-signal">shipment.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg text-ink-2">
            Tell us what you need. Rough is fine: we&apos;ll turn it into a fixed scope, a price and a milestone plan.
          </p>
          <ol className="mt-10 space-y-4">
            {site.process.slice(0, 3).map((p, i) => (
              <li key={p.step} className="flex gap-4">
                <span className="grid size-8 shrink-0 place-items-center border-2 border-ink bg-card font-mono text-xs font-bold">{i + 1}</span>
                <div>
                  <p className="font-bold">{p.step}</p>
                  <p className="text-sm text-ink-2">{p.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <BriefForm projectTypes={site.projectTypes} budgets={site.budgets} timelines={site.timelines} />
      </div>
    </section>
  );
}
