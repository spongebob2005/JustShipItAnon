/** Layout shared by the privacy notice and the terms: a dated title, a lead line and numbered-looking cards. */
export function LegalPage({
  updated,
  title,
  accent,
  lead,
  sections,
}: {
  updated: string;
  title: string;
  accent: string;
  lead: React.ReactNode;
  sections: { title: string; body: React.ReactNode }[];
}) {
  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto max-w-3xl px-5 py-16 lg:py-24">
        <p className="label mb-4">{"// "}Last updated {updated}</p>
        <h1 className="display text-4xl min-[22.5rem]:text-5xl sm:text-6xl">
          {title} <span className="text-signal-text">{accent}</span>
        </h1>
        <p className="mt-6 text-lg text-ink-2">{lead}</p>
        <div className="mt-12 space-y-10">
          {sections.map((s) => (
            <div key={s.title} className="border-2 border-ink bg-card p-6">
              <h2 className="mb-3 text-xl font-bold">{s.title}</h2>
              <div className="space-y-3 text-ink-2">{s.body}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
