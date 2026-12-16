import Link from "next/link";
import { site } from "@/content/site";

export default function Home() {
  return (
    <>
      <Hero />
      <Ticker />
      <Services />
      <Process />
      <PortalPreview />
      <Pricing />
      <Faq />
      <Cta />
    </>
  );
}

function Hero() {
  const [a, b, c] = site.tagline.split(". ").map((s) => s.replace(/\.$/, ""));
  return (
    <section className="paper-grid relative overflow-hidden border-b-2 border-ink">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 grid-cols-1 lg:grid-cols-[1.25fr_1fr] lg:py-28">
        <div>
          <p className="label rise mb-6 inline-flex items-center gap-2 border-2 border-ink bg-card px-2 py-1 !text-ink">
            <span className="pulse-dot size-2 bg-signal" /> {site.availability}
          </p>
          <h1 className="display text-[clamp(2.6rem,5.6vw,4.75rem)]">
            <span className="rise block" style={{ animationDelay: "60ms" }}>{a}.</span>
            <span className="rise block" style={{ animationDelay: "140ms" }}>{b}.</span>
            <span className="rise block text-signal" style={{ animationDelay: "220ms" }}>{c}.</span>
          </h1>
          <p className="rise mt-8 max-w-xl text-lg text-ink-2" style={{ animationDelay: "320ms" }}>{site.pitch}</p>
          <div className="rise mt-10 flex flex-wrap gap-4" style={{ animationDelay: "400ms" }}>
            <Link href="/start" className="btn btn-signal px-6 py-3 text-base">Send us your brief →</Link>
            <Link href="/#process" className="btn px-6 py-3 text-base">How it works</Link>
          </div>
        </div>
        <ShippingLabel />
      </div>
    </section>
  );
}

/** A freight-tag style card showing what a project tracking page looks like. */
function ShippingLabel() {
  const steps = ["Brief", "Quote", "Build", "Review", "Ship"];
  const current = 2;
  const bars = [3, 1, 2, 1, 3, 2, 1, 1, 3, 1, 2, 3, 1, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 3, 2, 1, 3, 1, 2, 1];
  return (
    <div className="rise relative mx-auto w-full max-w-md rotate-[1.5deg]" style={{ animationDelay: "250ms" }}>
      <div className="absolute inset-0 translate-x-3 translate-y-3 bg-ink" aria-hidden />
      <div className="relative border-2 border-ink bg-card">
        <div className="flex items-start justify-between border-b-2 border-ink p-4">
          <div>
            <p className="label">Tracking no.</p>
            <p className="display mt-1 text-2xl">JSI-0042</p>
          </div>
          <div className="bg-signal px-2 py-1 font-mono text-xs font-bold text-white">PRIORITY</div>
        </div>
        <div className="grid grid-cols-2 border-b-2 border-ink">
          <div className="border-r-2 border-ink p-4">
            <p className="label">From</p>
            <p className="mt-1 font-semibold">Anon studio</p>
          </div>
          <div className="p-4">
            <p className="label">To</p>
            <p className="mt-1 font-semibold">Your client</p>
          </div>
        </div>
        <ol className="space-y-3 border-b-2 border-ink p-4">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3 text-sm">
              <span
                className={`grid size-5 place-items-center border-2 border-ink text-[10px] font-bold ${
                  i < current ? "bg-ink text-paper" : i === current ? "bg-signal text-white" : "bg-card"
                }`}
              >
                {i < current ? "✓" : i + 1}
              </span>
              <span className={i > current ? "text-muted" : "font-semibold"}>{s}</span>
              {i === current && <span className="label ml-auto flex items-center gap-1 !text-signal"><span className="pulse-dot size-1.5 bg-signal" />in progress</span>}
            </li>
          ))}
        </ol>
        <div className="flex items-end justify-between gap-4 p-4">
          <div>
            <p className="label">ETA</p>
            <p className="font-mono text-sm font-semibold">4 weeks · fixed scope</p>
          </div>
          <div className="flex h-10 items-end gap-[2px]" aria-hidden>
            {bars.map((w, i) => (
              <span key={i} className="h-full bg-ink" style={{ width: w }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Ticker() {
  const items = [...site.ticker, ...site.ticker];
  return (
    <div className="band overflow-hidden border-b-2 border-ink bg-ink py-3 text-paper">
      <div className="marquee">
        {items.map((t, i) => (
          <span key={i} className="display flex items-center gap-6 px-6 text-sm">
            {t} <span className="text-signal">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function SectionHead({ id, kicker, title, children }: { id: string; kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div id={id} className="mb-12 grid scroll-mt-24 gap-4 grid-cols-1 md:grid-cols-[1fr_1fr] md:items-end">
      <div>
        <p className="label mb-3">{kicker}</p>
        <h2 className="display text-4xl sm:text-5xl">{title}</h2>
      </div>
      {children && <p className="max-w-md text-ink-2 md:justify-self-end">{children}</p>}
    </div>
  );
}

function Services() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-24">
      <SectionHead id="services" kicker="// What we ship" title="Pick a crate.">
        Every engagement runs through the same portal and the same review loop, whatever the size.
      </SectionHead>
      <div className="grid border-l-2 border-t-2 border-ink grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {site.services.map((s) => (
          <article key={s.code} className="group border-b-2 border-r-2 border-ink bg-card p-6 transition-colors hover:bg-ink hover:text-paper">
            <p className="label group-hover:!text-signal">{s.code}</p>
            <h3 className="mt-6 text-xl font-bold">{s.title}</h3>
            <p className="mt-2 text-sm text-ink-2 group-hover:text-paper/75">{s.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Process() {
  return (
    <section className="border-y-2 border-ink bg-paper-2">
      <div className="mx-auto max-w-7xl px-5 py-24">
        <SectionHead id="process" kicker="// The route" title="Five stops. No detours.">
          The same five stages appear on your tracking page, so you always know where your project is.
        </SectionHead>
        <ol className="relative grid gap-6 grid-cols-1 md:grid-cols-5">
          <div className="absolute left-0 right-0 top-5 hidden h-0.5 bg-ink md:block" aria-hidden />
          {site.process.map((p, i) => (
            <li key={p.step} className="relative">
              <span className={`relative grid size-10 place-items-center border-2 border-ink font-mono text-sm font-bold ${i === site.process.length - 1 ? "bg-signal text-white" : "bg-card"}`}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="display mt-5 text-xl">{p.step}</h3>
              <p className="mt-2 text-sm text-ink-2">{p.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function PortalPreview() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-24">
      <SectionHead id="portal" kicker="// Client portal" title="Every project gets a tracking page.">
        Your client logs in and sees exactly what shipped, what is waiting on them, and what they owe. No status emails.
      </SectionHead>
      {/* mr-3 on phones leaves room for the 12px offset shadow, which would otherwise pass the screen edge. */}
      <div className="relative mr-3 sm:mr-0">
        <div className="absolute inset-0 translate-x-3 translate-y-3 bg-ink" aria-hidden />
        <div className="relative border-2 border-ink bg-card">
          <div className="flex items-center gap-2 border-b-2 border-ink bg-paper-2 px-4 py-2">
            <span className="size-3 border-2 border-ink bg-signal" />
            <span className="size-3 border-2 border-ink" />
            <span className="size-3 border-2 border-ink" />
            <span className="label ml-3">portal / projects / JSI-0042</span>
          </div>
          <div className="grid gap-6 p-6 grid-cols-1 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="display text-2xl">Customer dashboard</h3>
                <span className="badge tone-warn">In review</span>
              </div>
              <div className="h-2.5 border-2 border-ink"><div className="h-full w-3/5 bg-signal" /></div>
              {[
                ["Staging build", "v2", "Awaiting review", "warn"],
                ["Staging build", "v1", "Changes requested", "bad"],
                ["Wireframes", "v1", "Approved", "good"],
              ].map(([t, v, s, tone]) => (
                <div key={t + v} className="flex flex-wrap items-center justify-between gap-2 border-2 border-ink p-3">
                  <div>
                    <p className="font-semibold">{t} <span className="font-mono text-xs text-muted">{v}</span></p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`badge tone-${tone}`}>{s}</span>
                    {tone === "warn" && <span className="btn btn-sm btn-signal">Approve</span>}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-3 border-2 border-ink p-4">
              <p className="label">Activity</p>
              {["Shipped Staging build v2", "You requested changes on v1", "Invoice sent: Final payment", "Approved Wireframes v1"].map((a, i) => (
                <p key={a} className="flex gap-3 text-sm">
                  <span className={`mt-1.5 size-2 shrink-0 ${i === 0 ? "bg-signal" : "bg-ink"}`} />
                  {a}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Pricing() {
  return (
    <section className="band border-y-2 border-ink bg-ink text-paper">
      <div className="mx-auto max-w-7xl px-5 py-24">
        <div id="pricing" className="mb-12 scroll-mt-24">
          <p className="label mb-3 !text-paper/50">{"// "}Rates</p>
          <h2 className="display text-4xl sm:text-5xl">Flat rates. Fixed scope.</h2>
        </div>
        <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
          {site.plans.map((p) => (
            <article key={p.name} className={`flex flex-col border-2 p-6 ${p.featured ? "border-signal bg-signal text-white" : "border-paper/30"}`}>
              <div className="flex items-center justify-between">
                <h3 className="display text-2xl">{p.name}</h3>
                {p.featured && <span className="bg-ink px-2 py-0.5 font-mono text-[10px] font-bold text-paper">MOST BOOKED</span>}
              </div>
              <p className="mt-6 text-4xl font-extrabold">{p.price}</p>
              <p className={`label mt-1 ${p.featured ? "!text-white/80" : "!text-paper/50"}`}>{p.unit}</p>
              <p className={`mt-4 text-sm ${p.featured ? "text-white/90" : "text-paper/70"}`}>{p.blurb}</p>
              <ul className="mt-6 space-y-2 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2"><span>→</span>{f}</li>
                ))}
              </ul>
              <Link href="/start" className={`btn mt-8 ${p.featured ? "btn-ink !border-ink" : "btn-signal"}`}>Get a quote</Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section className="mx-auto max-w-4xl px-5 py-24">
      <div id="faq" className="mb-10 scroll-mt-24">
        <p className="label mb-3">{"// "}Customs declarations</p>
        <h2 className="display text-4xl sm:text-5xl">Questions.</h2>
      </div>
      <div className="border-t-2 border-ink">
        {site.faq.map((f) => (
          <details key={f.q} className="group border-b-2 border-ink">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-lg font-bold">
              {f.q}
              <span className="grid size-7 shrink-0 place-items-center border-2 border-ink font-mono transition-transform group-open:rotate-45 group-open:bg-signal group-open:text-white">+</span>
            </summary>
            <p className="pb-6 pr-12 text-ink-2">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Cta() {
  return (
    <section className="paper-grid border-t-2 border-ink">
      <div className="mx-auto flex max-w-7xl flex-col items-start gap-8 px-5 py-24 md:flex-row md:items-center md:justify-between">
        <h2 className="display max-w-3xl text-4xl min-[22.5rem]:text-5xl sm:text-6xl">
          Got a project sitting in a drawer? <span className="text-signal">Ship it.</span>
        </h2>
        <Link href="/start" className="btn btn-signal px-8 py-4 text-lg">Start a project →</Link>
      </div>
    </section>
  );
}
