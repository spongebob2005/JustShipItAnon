import { logout } from "@/app/actions/auth";
import type { User } from "@/lib/types";
import { Logo } from "./ui";
import { NavLinks } from "./nav-links";

const NAV = {
  admin: [
    { href: "/admin", label: "Overview", exact: true },
    { href: "/admin/projects/new", label: "New project" },
    { href: "/admin/clients", label: "Clients" },
    { href: "/admin/leads", label: "Leads" },
    { href: "/admin/invoices", label: "Invoices" },
    { href: "/admin/outbox", label: "Outbox" },
  ],
  client: [
    { href: "/portal", label: "My projects", exact: true },
    { href: "/portal/invoices", label: "Invoices" },
  ],
};

export function AppShell({ user, children }: { user: User; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="no-print sticky top-0 z-40 border-b-2 border-ink bg-paper">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5">
          <Logo href={user.role === "admin" ? "/admin" : "/portal"} />
          <span className={`hidden font-mono text-[10px] font-bold sm:inline ${user.role === "admin" ? "bg-signal text-white" : "bg-ink text-paper"} px-1.5 py-0.5`}>
            {user.role === "admin" ? "STUDIO" : "CLIENT"}
          </span>
          <NavLinks items={NAV[user.role]} />
          <div className="ml-auto flex items-center gap-2">
            <a href="/account" className="hidden text-right text-sm leading-tight hover:text-signal sm:block">
              <span className="block font-semibold">{user.name}</span>
              <span className="block text-xs text-muted">{user.company ?? user.email}</span>
            </a>
            <form action={logout}>
              <button className="btn btn-sm">Log out</button>
            </form>
          </div>
        </div>
        <div className="overflow-x-auto border-t-2 border-ink px-5 py-2 md:hidden">
          <NavLinks items={NAV[user.role]} mobile />
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-10">{children}</main>
    </div>
  );
}
