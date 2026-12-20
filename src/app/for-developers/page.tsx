import type { Metadata } from "next";
import { Badge } from "@/components/ui";
import { pitch, replyMailto } from "@/content/for-developers";
import { site } from "@/content/site";

// Shared only by link: kept out of search engines, and not linked from anywhere on the site.
export const metadata: Metadata = {
  title: { absolute: pitch.metaTitle },
  description: pitch.metaDescription,
  openGraph: { title: pitch.metaTitle, description: pitch.metaDescription },
  twitter: { title: pitch.metaTitle, description: pitch.metaDescription },
  robots: { index: false, follow: false },
};

export default function ForDevelopersPage() {
  return (
    <>
      <section className="paper-grid border-b-2 border-ink">
        <div className="mx-auto max-w-5xl px-5 py-16 sm:py-24">
          <p className="label mb-6 inline-flex border-2 border-ink bg-card px-2 py-1 !text-ink">{pitch.kicker}</p>
          <h1 className="display text-[clamp(2.1rem,5.4vw,4rem)]">{pitch.headline}</h1>
          <p className="mt-8 max-w-2xl text-lg text-ink-2">{pitch.subhead}</p>
          <a href="#questions" className="btn btn-signal mt-10 px-6 py-3 text-base">Answer three questions ↓</a>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-16 sm:py-20">
        <p className="label mb-3">{"// The problem"}</p>
        <h2 className="display text-3xl sm:text-4xl">{pitch.problem.title}</h2>
        <ul className="mt-8 grid border-l-2 border-t-2 border-ink grid-cols-1 sm:grid-cols-2">
          {pitch.problem.tools.map((t, i) => (
            <li key={t} className="border-b-2 border-r-2 border-ink bg-card p-5">
              <p className="label">{String(i + 1).padStart(2, "0")}</p>
              <p className="mt-2 font-semibold">{t}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-2xl text-ink-2">{pitch.problem.body}</p>
      </section>

      <section className="border-y-2 border-ink bg-paper-2">
        <div className="mx-auto max-w-5xl px-5 py-16 sm:py-20">
          <p className="label mb-3">{"// The loop"}</p>
          <h2 className="display text-3xl sm:text-4xl">Push code. Get approved. Get paid.</h2>
          <ol className="mt-10 space-y-8">
            {pitch.loop.map((s, i) => (
              <li key={s.step} className="grid gap-4 border-2 border-ink bg-card p-5 sm:p-6 grid-cols-1 md:grid-cols-[auto_1fr]">
                <span className={`grid size-10 place-items-center border-2 border-ink font-mono text-sm font-bold ${i === pitch.loop.length - 1 ? "bg-signal text-white" : "bg-card"}`}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="display text-xl">{s.step}</h3>
                    {s.today ? <Badge tone="good">Works today</Badge> : <Badge tone="warn">Coming next</Badge>}
                  </div>
                  <p className="mt-2 max-w-2xl text-ink-2">{s.body}</p>
                  {s.image && (
                    // eslint-disable-next-line @next/next/no-img-element -- plain img keeps the static screenshot simple
                    <img
                      src={s.image.src}
                      alt={s.image.alt}
                      width={s.image.width}
                      height={s.image.height}
                      loading="lazy"
                      className="mt-5 h-auto max-w-full border-2 border-ink"
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-6 px-5 py-16 sm:py-20 grid-cols-1 md:grid-cols-2">
        <div className="border-2 border-ink bg-card p-6">
          <p className="label mb-4">{pitch.worksTodayLabel}</p>
          <ul className="space-y-3">
            {pitch.worksToday.map((t) => (
              <li key={t} className="flex gap-3"><span className="font-bold text-signal" aria-hidden>✓</span><span>{t}</span></li>
            ))}
          </ul>
        </div>
        <div className="border-2 border-dashed border-ink p-6">
          <p className="label mb-4">Being built next</p>
          <ul className="space-y-3">
            {pitch.buildingNext.map((t) => (
              <li key={t} className="flex gap-3"><span className="font-bold" aria-hidden>→</span><span>{t}</span></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 pb-16 sm:pb-20">
        <p className="label mb-3">{"// Who it's for"}</p>
        <ul className="grid gap-3 grid-cols-1 sm:grid-cols-2">
          {pitch.audience.map((t) => (
            <li key={t} className="border-l-4 border-signal pl-4 font-semibold">{t}</li>
          ))}
        </ul>
      </section>

      <section id="questions" className="band scroll-mt-20 border-t-2 border-ink bg-ink text-paper">
        <div className="mx-auto max-w-5xl px-5 py-16 sm:py-20">
          <p className="label mb-3 !text-paper/60">{"// Help shape it"}</p>
          <h2 className="display text-3xl sm:text-4xl">Three questions.</h2>
          <ol className="mt-8 space-y-4">
            {pitch.questions.map((q, i) => (
              <li key={q} className="flex gap-4 text-lg">
                <span className="font-mono font-bold text-signal">{i + 1}.</span>
                <span>{q}</span>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-paper/80">{pitch.earlyAccess}</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <a href={replyMailto()} className="btn btn-signal px-6 py-3 text-base">Reply by email →</a>
            <p className="text-sm text-paper/70">
              or write to <span className="select-all font-mono text-paper [overflow-wrap:anywhere]">{site.email}</span>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
