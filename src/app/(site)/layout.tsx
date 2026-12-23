import { cookies } from "next/headers";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/ui";
import { site } from "@/content/site";
import { directoryEnabled } from "@/lib/config";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

const sections = [
  { href: "/#features", label: "Features" },
  { href: "/#how", label: "How it works" },
  { href: "/#portal", label: "Client portal" },
  { href: "/#money", label: "Getting paid" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const list = directoryEnabled();
  const nav = list ? [...sections, { href: "/developers", label: "Developers" }] : sections;
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <>
      <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-5 sm:gap-6">
          <Logo />
          {/* Just above the lg breakpoint there's room for five links on one line, not six or seven. */}
          <nav className="hidden items-center gap-4 whitespace-nowrap text-sm font-semibold lg:flex xl:gap-6">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className={`hover:text-signal-text ${n.href === "/#portal" || (list && n.href === "/#how") ? "hidden xl:inline" : ""}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-3">
            {/* No room on the narrowest phones (under 360px); they follow the phone's own setting. */}
            <div className="max-[22.5rem]:hidden">
              <ThemeToggle initial={theme} />
            </div>
            <Link href="/login" className="btn btn-sm btn-ghost !hidden sm:!inline-flex">
              Sign in
            </Link>
            <Link href="/signup" className="btn btn-sm btn-signal">
              <span className="sm:hidden">Sign up →</span>
              <span className="hidden sm:inline">Create an account →</span>
            </Link>
          </div>
        </div>
      </header>

      <main>{children}</main>

      <footer className="band bg-ink text-paper">
        <div className="hazard h-3" />
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 grid-cols-1 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <Logo invert />
            <p className="mt-4 max-w-sm text-sm text-paper/70">{site.pitch}</p>
          </div>
          <div className="grid content-start gap-2 text-sm">
            <p className="label !text-paper/65">Product</p>
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-signal-text">
                {n.label}
              </Link>
            ))}
          </div>
          <div className="grid content-start gap-2 text-sm">
            <p className="label !text-paper/65">Account</p>
            <Link href="/signup" className="hover:text-signal-text">Create a developer account</Link>
            {list && <Link href="/signup/client" className="hover:text-signal-text">Create a client account</Link>}
            <Link href="/login" className="hover:text-signal-text">Sign in</Link>
            <a href={`mailto:${site.email}`} className="break-all hover:text-signal-text">{site.email}</a>
            <Link href="/privacy" className="hover:text-signal-text">Privacy notice</Link>
            <Link href="/terms" className="hover:text-signal-text">Terms</Link>
            <Link href="/refunds" className="hover:text-signal-text">Refund policy</Link>
          </div>
        </div>
        <div className="border-t border-paper/15">
          <p className="label mx-auto max-w-7xl px-5 py-5 !text-paper/65">
            © {new Date().getFullYear()} {site.name} · Shipped, not signed.
          </p>
        </div>
      </footer>
    </>
  );
}
