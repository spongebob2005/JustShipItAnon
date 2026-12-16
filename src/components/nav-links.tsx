"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; exact?: boolean; count?: number; countLabel?: string };

/** Sidebar links: a vertical list from md up, a scrolling row on small screens. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const active = (i: NavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/"));
  return (
    <nav className="relative flex gap-1 overflow-x-auto px-3 pb-3 text-sm font-semibold md:flex-col md:overflow-visible md:px-3 md:pb-0">
      {items.map((i) => {
        const on = active(i);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={on ? "page" : undefined}
            className={`flex shrink-0 items-center justify-between gap-3 border-2 px-3 py-2 ${
              on ? "border-ink bg-ink text-paper" : "border-transparent hover:border-ink"
            }`}
          >
            {i.label}
            {!!i.count && (
              <span className={`min-w-6 px-1.5 text-center font-mono text-xs ${on ? "bg-signal text-white" : "bg-signal text-white"}`} title={i.countLabel}>
                {i.count}
                {i.countLabel && <span className="sr-only"> {i.countLabel}</span>}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
