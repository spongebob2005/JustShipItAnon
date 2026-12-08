import { cookies } from "next/headers";
import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { site } from "@/content/site";
import { get } from "@/lib/db";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import type { User } from "@/lib/types";
import { NavLinks, type NavItem } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";
import { Logo } from "./ui";

/** Counts shown next to nav items: what's waiting on this person. One small COUNT query. */
async function navFor(user: User): Promise<NavItem[]> {
  if (user.role === "admin") {
    const newLeads = (await get<{ n: number }>("SELECT COUNT(*) AS n FROM leads WHERE status = 'new'"))?.n ?? 0;
    return [
      { href: "/admin", label: "Overview", exact: true },
      { href: "/admin/projects/new", label: "New project" },
      { href: "/admin/clients", label: "Clients" },
      { href: "/admin/leads", label: "Leads", count: newLeads, countLabel: "new" },
      { href: "/admin/invoices", label: "Invoices" },
      { href: "/admin/outbox", label: "Outbox & setup" },
      { href: "/account", label: "Account" },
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
    { href: "/account", label: "Account" },
  ];
}

export async function AppShell({ user, children }: { user: User; children: React.ReactNode }) {
  const admin = user.role === "admin";
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="no-print sticky top-0 z-40 flex flex-col border-b-2 border-ink bg-paper md:h-dvh md:border-b-0 md:border-r-2">
        <div className="flex items-center justify-between gap-3 px-5 py-4 md:py-6">
          <Logo href={admin ? "/admin" : "/portal"} />
          {admin && <span className="bg-signal px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">STUDIO</span>}
        </div>
        <NavLinks items={await navFor(user)} />
        <div className="mt-auto hidden border-t-2 border-ink p-4 md:block">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-xs text-muted">{user.company ?? user.email}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            {!admin && (
              <a href={`mailto:${site.email}`} className="text-xs underline underline-offset-2 hover:text-signal">Email the studio</a>
            )}
            <div className="ml-auto flex items-center gap-2">
              <ThemeToggle initial={theme} compact />
              <form action={logout}>
                <button className="btn btn-sm">Log out</button>
              </form>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t-2 border-ink px-5 py-2 text-sm md:hidden">
          <Link href="/account" className="truncate font-semibold">{user.name}</Link>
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
