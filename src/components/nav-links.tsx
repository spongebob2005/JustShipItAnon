"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; exact?: boolean; wideOnly?: boolean; count?: number; countLabel?: string };

/** Sidebar links: a vertical list from md up, a row on small screens, where Account sits in the bar below instead. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const active = (i: NavItem) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/"));
  return (
    <nav aria-label="Main" className="flex flex-wrap px-3 pb-3 text-sm font-semibold md:flex-col md:gap-1 md:pb-0">
      {items.map((i) => {
        const on = active(i);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={on ? "page" : undefined}
            className={`shrink-0 items-center justify-between gap-2 border-2 px-1.5 py-2 min-[23rem]:px-2.5 md:gap-3 md:px-3 ${i.wideOnly ? "hidden md:flex" : "flex"} ${
              on ? "border-ink bg-ink text-paper" : "border-transparent hover:border-ink"
            }`}
          >
            {i.label}
            {!!i.count && (
              <span className={`min-w-6 px-1.5 text-center font-mono text-xs bg-signal text-signal-ink`} title={i.countLabel}>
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
