import Link from "next/link";
import type { Tone } from "@/lib/format";

export function Logo({ href = "/", invert = false }: { href?: string; invert?: boolean }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2" aria-label="JustShipItAnon home">
      <Mark className={`size-8 transition-transform group-hover:-rotate-6 ${invert ? "outline-2 outline-paper" : ""}`} />
      <span className={`display text-[0.8rem] sm:text-[0.95rem] ${invert ? "text-paper" : ""}`}>
        JustShipIt<span className="text-signal-text">/</span>Anon
      </span>
    </Link>
  );
}

/** The crate mark. Same geometry as public/brand/mark.svg. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" fill="var(--ink)" />
      <g stroke="var(--ink)" strokeWidth="2.6" strokeLinejoin="miter">
        <polygon points="14.7,22 32,32 32,52 14.7,42" fill="var(--paper)" />
        <polygon points="32,32 49.3,22 49.3,42 32,52" fill="var(--line)" />
        <polygon points="32,12 49.3,22 32,32 14.7,22" fill="var(--signal)" />
      </g>
    </svg>
  );
}

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`badge tone-${tone}`}>{children}</span>;
}

export function Progress({ value, label = "Milestones done", className = "" }: { value: number; label?: string; className?: string }) {
  return (
    <div className={`h-2.5 w-full border-2 border-ink bg-card ${className}`} role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full bg-signal transition-[width] duration-500" style={{ width: `${value}%` }} />
    </div>
  );
}

export function PageHeader({ kicker, title, children }: { kicker?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
      <div>
        {kicker && <p className="label mb-2">{kicker}</p>}
        <h1 className="display text-3xl sm:text-4xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
}

export function Section({ title, aside, children, className = "" }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      <header className="flex items-center justify-between gap-3 border-b-2 border-ink px-4 py-3">
        <h2 className="label !text-ink !text-[0.75rem] font-semibold">{title}</h2>
        {aside}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, accent = false }: { label: string; value: React.ReactNode; hint?: string; accent?: boolean }) {
  return (
    <div className={`card p-4 ${accent ? "!bg-signal text-signal-ink" : ""}`}>
      <p className={`label ${accent ? "!text-signal-ink" : ""}`}>{label}</p>
      <p className="display mt-3 text-3xl">{value}</p>
      {hint && <p className={`mt-1 text-xs ${accent ? "" : "text-muted"}`}>{hint}</p>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="border-2 border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;
}
