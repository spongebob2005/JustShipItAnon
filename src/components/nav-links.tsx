"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; exact?: boolean };

export function NavLinks({ items, mobile = false }: { items: Item[]; mobile?: boolean }) {
  const path = usePathname();
  const active = (i: Item) => (i.exact ? path === i.href : path === i.href || path.startsWith(i.href + "/"));
  return (
    <nav className={mobile ? "flex gap-4 text-sm font-semibold" : "hidden items-center gap-1 text-sm font-semibold md:flex"}>
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className={`whitespace-nowrap px-2.5 py-1 ${active(i) ? "bg-ink text-paper" : "hover:text-signal"}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
