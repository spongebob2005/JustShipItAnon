import { cookies } from "next/headers";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/ui";
import { site } from "@/content/site";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

/**
 * Hidden developer pitch page. Its own bare header on purpose: no studio nav, no
 * "Start a project", so developers aren't steered into the studio flow.
 */
export default async function ForDevelopersLayout({ children }: { children: React.ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <>
      <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-5">
          <Logo />
          <ThemeToggle initial={theme} />
        </div>
      </header>

      <main>{children}</main>

      <footer className="band bg-ink text-paper">
        <div className="hazard h-3" />
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm">
          <p className="label !text-paper/50">© {new Date().getFullYear()} {site.name}</p>
          <a href={`mailto:${site.email}`} className="[overflow-wrap:anywhere] hover:text-signal">{site.email}</a>
        </div>
      </footer>
    </>
  );
}
