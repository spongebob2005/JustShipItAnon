import { cookies } from "next/headers";
import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { get } from "@/lib/db";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import type { Area, User } from "@/lib/types";
import { NavLinks, type NavItem } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";
import { Logo } from "./ui";

/** Counts shown next to nav items: what's waiting on this person. One small COUNT query. */
async function navFor(user: User, area: Area): Promise<NavItem[]> {
  if (area === "studio") {
    const requests = await get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM project_requests WHERE developer_id = ? AND status = 'waiting' AND expires_at > ?", user.id, Date.now(),
    );
    return [
      { href: "/studio", label: "Overview", exact: true },
      { href: "/studio/projects/new", label: "New project" },
      { href: "/studio/requests", label: "Requests", count: requests?.n ?? 0, countLabel: "waiting for your answer" },
      { href: "/studio/clients", label: "Clients" },
      { href: "/studio/invoices", label: "Invoices" },
      { href: "/studio/profile", label: "Profile" },
      { href: "/account", label: "Account", wideOnly: true },
    ];
  }
  const counts = await get<{ reviews: number; invoices: number }>(
    `SELECT (SELECT COUNT(*) FROM deliverables d JOIN projects p ON p.id = d.project_id WHERE p.client_id = ? AND d.status = 'in_review') AS reviews,
            (SELECT COUNT(*) FROM invoices i JOIN projects p ON p.id = i.project_id WHERE p.client_id = ? AND i.status = 'sent') AS invoices`,
    user.id,
    user.id,
  );
  const dueInvoices = counts?.invoices ?? 0;
  const waiting = (counts?.reviews ?? 0) + dueInvoices;
  return [
    { href: "/portal", label: "Overview", exact: true, count: waiting, countLabel: "waiting on you" },
    { href: "/portal/invoices", label: "Invoices", count: dueInvoices, countLabel: "to pay" },
    { href: "/account", label: "Account", wideOnly: true },
  ];
}

/** Does this developer also have a client side (someone else's projects, or a request to someone)? Then they get a Studio/Portal switch. */
async function alsoAClient(user: User) {
  return Boolean(await get("SELECT 1 AS ok WHERE EXISTS (SELECT 1 FROM developer_clients WHERE client_id = ?) OR EXISTS (SELECT 1 FROM project_requests WHERE client_id = ?)", user.id, user.id));
}

/**
 * The signed-in frame. `area` is which side this page belongs to; pages outside both (Account,
 * an invoice) pass none and get the side the account lands on.
 */
export async function AppShell({ user, area, children }: { user: User; area?: Area; children: React.ReactNode }) {
  const side: Area = area ?? (user.is_developer ? "studio" : "portal");
  const studio = side === "studio";
  const showSwitch = Boolean(user.is_developer) && (await alsoAClient(user));
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside aria-label="Sidebar" className="no-print flex flex-col border-b-2 border-ink bg-paper md:sticky md:top-0 md:z-40 md:h-dvh md:border-b-0 md:border-r-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 py-4 md:py-6">
          <Logo href={`/${side}`} />
          {studio && !showSwitch && <span className="bg-signal px-1.5 py-0.5 font-mono text-[10px] font-bold text-signal-ink">STUDIO</span>}
        </div>
        {showSwitch && (
          <nav aria-label="Switch side" className="mx-5 mb-3 grid grid-cols-2 border-2 border-ink text-center text-xs font-semibold">
            <Link href="/studio" aria-current={studio ? "page" : undefined} className={`px-2 py-1.5 ${studio ? "bg-ink text-paper" : "hover:text-signal-text"}`}>
              Studio
            </Link>
            <Link href="/portal" aria-current={!studio ? "page" : undefined} className={`px-2 py-1.5 ${!studio ? "bg-ink text-paper" : "hover:text-signal-text"}`}>
              Portal
            </Link>
          </nav>
        )}
        <NavLinks items={await navFor(user, side)} />
        <div className="mt-auto hidden border-t-2 border-ink p-4 md:block">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.company ?? user.email}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="ml-auto flex items-center gap-2">
              <ThemeToggle initial={theme} compact />
              <form action={logout}>
                <button className="btn btn-sm">Log out</button>
              </form>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t-2 border-ink px-5 py-2 text-sm md:hidden">
          <Link href="/account" className="min-w-0 truncate py-1 font-semibold underline underline-offset-2">Account<span className="font-normal text-muted"> · {user.name}</span></Link>
          <div className="flex items-center gap-2">
            <ThemeToggle initial={theme} compact />
            <form action={logout}>
              <button className="btn btn-sm">Log out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-8 md:px-10 md:py-10">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
