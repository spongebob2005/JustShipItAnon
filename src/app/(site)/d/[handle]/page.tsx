import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui";
import { money } from "@/lib/format";
import { publicProfile } from "@/lib/profiles";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props, parent: ResolvingMetadata): Promise<Metadata> {
  const found = await publicProfile((await params).handle);
  if (!found || "movedTo" in found) return {};
  const { name, headline, about } = found.profile;
  const title = `${name}: ${headline}`;
  const description = (about ?? `See ${name}'s work and send a project request.`).replace(/\s+/g, " ").slice(0, 200);
  // Setting openGraph here replaces the site's, picture included, so carry the picture over.
  const images = (await parent).openGraph?.images ?? [];
  return { title, description, openGraph: { title, description, type: "profile", images }, twitter: { card: "summary_large_image", title, description, images } };
}

/** A developer's public page. Everything on it was written by them and is shown as plain text. */
export default async function ProfilePage({ params }: Props) {
  const found = await publicProfile((await params).handle);
  if (!found) notFound();
  if ("movedTo" in found) redirect(`/d/${found.movedTo}`);
  const p = found.profile;
  const initials = p.name.split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0]).join("").toUpperCase();

  return (
    <section className="paper-grid border-b-2 border-ink">
      <div className="mx-auto max-w-3xl px-5 py-12 [overflow-wrap:anywhere] sm:py-16">
        <div className="card p-6 sm:p-9">
          <div className="flex flex-wrap items-center gap-4">
            <span aria-hidden className="display grid size-16 shrink-0 place-items-center border-2 border-ink bg-signal text-xl text-signal-ink">{initials}</span>
            <div className="min-w-0 flex-1 basis-40">
              <p className="text-lg font-bold">{p.name}</p>
              <Badge tone={p.taking ? "good" : "muted"}>{p.taking ? "Taking new projects" : "Fully booked"}</Badge>
            </div>
          </div>
          <h1 className="mt-6 text-3xl font-extrabold leading-tight sm:text-4xl">{p.headline}</h1>
          {p.from_cents !== null && <p className="mt-3 text-lg text-ink-2">Projects from <strong className="font-mono">{money(p.from_cents)}</strong></p>}
          {p.skills.length > 0 && (
            <ul aria-label="Skills" className="mt-5 flex flex-wrap gap-2">
              {p.skills.map((s) => <li key={s} className="border-2 border-line px-2 py-0.5 text-sm font-semibold">{s}</li>)}
            </ul>
          )}
          {p.about && <p className="mt-6 whitespace-pre-line text-ink-2">{p.about}</p>}
          {p.links.length > 0 && (
            <div className="mt-7">
              <h2 className="label">Past work</h2>
              <ul className="mt-2 divide-y-2 divide-line border-y-2 border-line">
                {p.links.map((l) => (
                  <li key={l.url + l.title}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="flex flex-wrap items-baseline justify-between gap-x-4 py-3 hover:text-signal-text">
                      <span className="font-semibold underline underline-offset-2">{l.title}</span>
                      <span className="text-sm text-muted">{new URL(l.url).hostname.replace(/^www\./, "")}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-8">
            {p.taking ? (
              <>
                <Link href={`/d/${p.handle}/request`} className="btn btn-signal w-full py-3 text-base sm:w-auto">Request a project</Link>
                <p className="mt-3 text-sm text-muted">Free to send. {p.name} decides whether to take it on, and you pay them directly.</p>
              </>
            ) : (
              <p className="border-2 border-line px-4 py-3 text-sm text-ink-2">{p.name} isn&apos;t taking new projects right now.</p>
            )}
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-muted">
          <Link href={`/d/${p.handle}/report`} rel="nofollow" className="underline underline-offset-2 hover:text-signal-text">Report this page</Link>
        </p>
      </div>
    </section>
  );
}
