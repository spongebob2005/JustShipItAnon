import { cookies } from "next/headers";
import { ShipmentTrack } from "@/components/shipment-track";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/ui";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

const SAMPLE_ROUTE = [
  { title: "Brief", done: true },
  { title: "Design", done: true },
  { title: "Build", done: false },
  { title: "Review", done: false },
  { title: "Ship", done: false },
];

/** The two-column frame shared by sign-in, sign-up, email confirmation, password reset and invites. */
export async function AuthFrame({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[1fr_minmax(28rem,36rem)]">
      <section className="band relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-paper lg:flex" aria-hidden>
        <Logo invert />
        <div className="max-w-xl">
          <p className="display text-5xl xl:text-6xl">Every project, stop by stop.</p>
          <p className="mt-6 max-w-md text-paper/70">
            Freelance developers run their projects here. Their clients see what&apos;s shipped, approve work, send messages
            and pay invoices in one place.
          </p>
          <div className="mt-14 max-w-lg">
            <ShipmentTrack stops={SAMPLE_ROUTE} dark />
          </div>
        </div>
        <span className="hazard h-2 w-24" />
      </section>

      <main className="paper-grid relative flex flex-col justify-center px-5 py-12 sm:px-12">
        <div className="absolute right-5 top-5">
          <ThemeToggle initial={parseTheme((await cookies()).get(THEME_COOKIE)?.value)} />
        </div>
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-10 lg:hidden"><Logo /></div>
          <h1 className="display text-4xl">{title}</h1>
          {intro && <p className="mt-3 text-ink-2">{intro}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}
