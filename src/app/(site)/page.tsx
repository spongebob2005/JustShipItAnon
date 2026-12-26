import Link from "next/link";
import { site } from "@/content/site";
import { plansEnabled } from "@/lib/config";
import { liveOffer } from "@/lib/offer";
import { PRO_PRICE } from "@/lib/plans";

export default function Home() {
  return (
    <>
      <Hero />
      <Ticker />
      <Features />
      <Steps />
      <PortalPreview />
      <Money />
      <Plans />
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
            <span className="pulse-dot size-2 bg-signal" /> {plansEnabled() ? site.withPlans.badge : site.badge}
          </p>
          <h1 className="display text-[clamp(2.15rem,9.6vw,4.75rem)] lg:text-[clamp(2.6rem,5.6vw,4.75rem)]">
            <span className="rise block" style={{ animationDelay: "60ms" }}>{a}.</span>
            <span className="rise block" style={{ animationDelay: "140ms" }}>{b}.</span>
            <span className="rise block text-signal-text" style={{ animationDelay: "220ms" }}>{c}.</span>
          </h1>
          <p className="rise mt-8 max-w-xl text-lg text-ink-2" style={{ animationDelay: "320ms" }}>{site.pitch}</p>
          <div className="rise mt-10 flex flex-wrap gap-4" style={{ animationDelay: "400ms" }}>
            <Link href="/signup" className="btn btn-signal px-6 py-3 text-base">Create a developer account →</Link>
            <Link href="/#how" className="btn px-6 py-3 text-base">How it works</Link>
          </div>
          <p className="rise mt-6 max-w-xl text-sm text-muted" style={{ animationDelay: "460ms" }}>
            {site.clientsNote} <Link href="/login" className="font-semibold text-ink underline underline-offset-2 hover:text-signal-text">Sign in</Link>
          </p>
        </div>
        <ShippingLabel />
      </div>
    </section>
  );
}

/** A freight-tag style card showing what a project tracking page looks like. */
function ShippingLabel() {
  const steps = site.steps.map((s) => s.step);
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
          <div className="bg-signal px-2 py-1 font-mono text-xs font-bold text-signal-ink">PRIORITY</div>
        </div>
        <div className="grid grid-cols-2 border-b-2 border-ink">
          <div className="border-r-2 border-ink p-4">
            <p className="label">From</p>
            <p className="mt-1 font-semibold">You</p>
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
                  i < current ? "bg-ink text-paper" : i === current ? "bg-signal text-signal-ink" : "bg-card"
                }`}
              >
                {i < current ? "✓" : i + 1}
              </span>
              <span className={i > current ? "text-muted" : "font-semibold"}>{s}</span>
              {i === current && <span className="label ml-auto flex items-center gap-1 !text-signal-text"><span className="pulse-dot size-1.5 bg-signal" />in progress</span>}
            </li>
          ))}
        </ol>
        <div className="flex items-end justify-between gap-4 p-4">
          <div>
            <p className="label">Next</p>
            <p className="font-mono text-sm font-semibold">v2 · waiting for review</p>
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
  const ticker = plansEnabled() ? [site.withPlans.ticker, ...site.ticker.slice(1)] : site.ticker;
  const items = [...ticker, ...ticker];
  return (
    <div className="band overflow-hidden border-b-2 border-ink bg-ink py-3 text-paper">
      <div className="marquee">
        {items.map((t, i) => (
          <span key={i} className="display flex items-center gap-6 px-6 text-sm">
            {t} <span className="text-signal-text">✦</span>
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

function Features() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-24">
      <SectionHead id="features" kicker="// What you get" title="One place per project.">
        Everything a client project needs between &ldquo;here&apos;s the link&rdquo; and &ldquo;paid&rdquo;, without four tools and an email chain.
      </SectionHead>
      <div className="reveal grid border-l-2 border-t-2 border-ink grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {site.features.map((s) => (
          <article key={s.code} className="group border-b-2 border-r-2 border-ink bg-card p-6 transition-colors hover:bg-ink hover:text-paper">
            <p className="label group-hover:!text-paper">{s.code}</p>
            <h3 className="mt-6 text-xl font-bold">{s.title}</h3>
            <p className="mt-2 text-sm text-ink-2 group-hover:text-paper/75">{s.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Steps() {
  return (
    <section className="border-y-2 border-ink bg-paper-2">
      <div className="mx-auto max-w-7xl px-5 py-24">
        <SectionHead id="how" kicker="// How it works" title="Five stops. No detours.">
          Your client follows the same route on their project page, so they always know what&apos;s next and what&apos;s waiting on them.
        </SectionHead>
        <ol className="relative grid gap-6 grid-cols-1 md:grid-cols-5">
          <div className="draw absolute left-0 right-0 top-5 hidden h-0.5 bg-ink md:block" aria-hidden />
          {site.steps.map((p, i) => (
            <li key={p.step} className="relative">
              <span className={`relative grid size-10 place-items-center border-2 border-ink font-mono text-sm font-bold ${i === site.steps.length - 1 ? "bg-signal text-signal-ink" : "bg-card"}`}>
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3 className="display mt-5 text-xl">{p.step}</h3>
              <p className="mt-2 text-sm text-ink-2">{p.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-16 grid gap-10 grid-cols-1 lg:grid-cols-2">
          <Shot src="/home/tracking.png" width={984} height={654} caption="Your client's project page: the milestone route, and what needs them now.">
            A project tracking page: milestones drawn as a route, and a Needs you box with a deliverable to review and an invoice to pay
          </Shot>
          <Shot src="/home/review.png" width={790} height={450} caption="Every version kept side by side, with Approve and Request changes.">
            Two versions of a staging build side by side: v2 waiting for review with Approve and Request changes buttons, v1 with the client&apos;s change request
          </Shot>
        </div>
      </div>
    </section>
  );
}

/** A real screenshot of the portal, framed in the brand's offset-shadow card. `children` is the alt text. */
function Shot({ src, width, height, caption, children }: { src: string; width: number; height: number; caption: string; children: string }) {
  return (
    <figure className="reveal">
      <div className="relative mr-3 sm:mr-0">
        <div className="absolute inset-0 translate-x-3 translate-y-3 bg-ink" aria-hidden />
        {/* eslint-disable-next-line @next/next/no-img-element -- a static screenshot: no image optimiser needed */}
        <img src={src} width={width} height={height} alt={children} loading="lazy" decoding="async" className="relative h-auto w-full border-2 border-ink" />
      </div>
      <figcaption className="mt-6 text-sm text-ink-2">{caption}</figcaption>
    </figure>
  );
}

function PortalPreview() {
  return (
    <section className="mx-auto max-w-7xl px-5 py-24">
      <SectionHead id="portal" kicker="// Client portal" title="Your client always knows where it stands.">
        They sign in and see exactly what you shipped, what is waiting on them, and what they owe. No status emails.
      </SectionHead>
      {/* pin-track is the tall scroll area; pin is the card that stays still inside it (see globals.css). */}
      <div className="pin-track">
        {/* mr-3 on phones leaves room for the 12px offset shadow, which would otherwise pass the screen edge. */}
        <div className="pin relative mr-3 sm:mr-0">
          <div className="absolute inset-0 translate-x-3 translate-y-3 bg-ink" aria-hidden />
          <div className="relative border-2 border-ink bg-card">
            <div className="flex items-center gap-2 border-b-2 border-ink bg-paper-2 px-4 py-2">
              <span className="size-3 border-2 border-ink bg-signal" />
              <span className="size-3 border-2 border-ink" />
              <span className="size-3 border-2 border-ink" />
              <span className="label ml-3">portal / projects / JSI-0042</span>
            </div>
            <div className="grid gap-6 p-6 grid-cols-1 lg:grid-cols-[1.4fr_1fr]">
              <div className="pin-rows space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="display text-2xl">Customer dashboard</h3>
                  <span className="badge tone-warn">In review</span>
                </div>
                <div className="h-2.5 border-2 border-ink"><div className="draw h-full w-3/5 bg-signal" /></div>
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
      </div>
    </section>
  );
}

function Money() {
  return (
    <section className="band border-y-2 border-ink bg-ink text-paper">
      <div className="mx-auto max-w-7xl px-5 py-24">
        <div id="money" className="mb-12 scroll-mt-24">
          <p className="label mb-3 !text-paper/65">{"// "}Getting paid</p>
          <h2 className="display text-4xl sm:text-5xl">{site.money.title}</h2>
        </div>
        <div className="reveal grid gap-6 grid-cols-1 lg:grid-cols-3">
          {(plansEnabled() ? [...site.money.points.slice(0, 2), site.withPlans.moneyPoint] : site.money.points).map((p, i) => (
            <article key={p.title} className={`flex flex-col border-2 p-6 ${i === 1 ? "border-signal bg-signal text-signal-ink" : "border-paper/30"}`}>
              <h3 className="display text-2xl">{p.title}</h3>
              <p className={`mt-4 text-sm ${i === 1 ? "" : "text-paper/70"}`}>{p.body}</p>
            </article>
          ))}
        </div>
        <Link href="/signup" className="btn btn-signal mt-10">Create a developer account →</Link>
      </div>
    </section>
  );
}

/** Always shown, so the price is public before Pro can be bought; until then Pro says "Opening soon". */
function Plans() {
  const open = plansEnabled();
  const offer = liveOffer();
  const plans = [
    { ...site.plans.free, price: "$0", pro: false },
    { ...site.plans.pro, price: PRO_PRICE, pro: true },
  ];
  return (
    <section className="mx-auto max-w-7xl px-5 pt-24">
      <div id="pricing" className="mb-10 scroll-mt-24">
        <p className="label mb-3">{"// "}Pricing</p>
        <h2 className="display text-4xl sm:text-5xl">{site.plans.title}</h2>
      </div>
      <div className="reveal grid max-w-4xl gap-6 grid-cols-1 md:grid-cols-2">
        {plans.map((p) => (
          <article key={p.name} className={`flex flex-col border-2 border-ink bg-card p-6 ${p.pro ? "shadow-[6px_6px_0_var(--signal)]" : ""}`}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold">{p.name}</h3>
              {p.pro && !open && <span className="label border-2 border-ink px-2 py-1 !text-ink">Opening soon</span>}
              {p.pro && offer && <span className="label border-2 border-ink px-2 py-1 !text-ink">{offer.name}</span>}
            </div>
            {p.pro && offer ? (
              <>
                <p className="mt-2">
                  <s className="mr-2 text-2xl text-muted"><span className="sr-only">Normally </span>{p.price}</s>
                  <span className="display text-5xl">{offer.price}</span> <span className="text-sm text-muted">a month</span>
                </p>
                <p className="mt-2 text-sm font-semibold">
                  For your first {offer.months} months, then {p.price} a month. Ends {offer.lastDay}.
                </p>
              </>
            ) : (
              <p className="mt-2"><span className="display text-5xl">{p.price}</span> <span className="text-sm text-muted">a month</span></p>
            )}
            <ul className="mb-6 mt-6 list-disc space-y-2 pl-5 text-sm text-ink-2">
              {p.features.map((f) => <li key={f}>{f}</li>)}
            </ul>
            <Link href="/signup" className={`btn mt-auto ${p.pro ? "btn-signal" : ""}`}>{!p.pro ? "Start free" : open ? "Sign up, then upgrade" : "Sign up free for now"}</Link>
          </article>
        ))}
      </div>
      <p className="mt-6 max-w-2xl text-sm text-muted">
        {open ? site.plans.note : site.plans.soonNote} Tax may be added to the price.{" "}
        <Link href="/refunds" className="font-semibold underline hover:text-signal-text">Refund policy</Link>
      </p>
    </section>
  );
}

function Faq() {
  return (
    <section className="mx-auto max-w-4xl px-5 py-24">
      <div id="faq" className="mb-10 scroll-mt-24">
        <p className="label mb-3">{"// "}Questions</p>
        <h2 className="display text-4xl sm:text-5xl">Before you sign up.</h2>
      </div>
      <div className="border-t-2 border-ink">
        {site.faq.map((f, i) => (i === 0 && plansEnabled() ? { ...f, a: site.withPlans.cost } : f)).map((f) => (
          <details key={f.q} className="group border-b-2 border-ink">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-lg font-bold">
              {f.q}
              <span className="grid size-7 shrink-0 place-items-center border-2 border-ink font-mono transition-transform group-open:rotate-45 group-open:bg-signal group-open:text-signal-ink">+</span>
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
        <div>
          <h2 className="display max-w-3xl text-4xl min-[22.5rem]:text-5xl sm:text-6xl">
            Your next client project, <span className="text-signal-text">in one place.</span>
          </h2>
          <p className="mt-6 max-w-xl text-sm text-muted">{site.clientsNote}</p>
        </div>
        <Link href="/signup" className="btn btn-signal shrink-0 px-8 py-4 text-lg">Create a developer account →</Link>
      </div>
    </section>
  );
}
