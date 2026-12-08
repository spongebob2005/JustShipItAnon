"use client";

import { useState } from "react";
import { THEME_COOKIE, type ThemePref } from "@/lib/theme";

const ORDER: ThemePref[] = ["system", "light", "dark"];
const LABEL: Record<ThemePref, string> = { system: "System", light: "Light", dark: "Dark" };

/**
 * Cycles System → Light → Dark. Writes the cookie the root layout reads, and updates <html> right
 * away so the switch is instant without a reload.
 */
export function ThemeToggle({ initial, compact = false }: { initial: ThemePref; compact?: boolean }) {
  const [pref, setPref] = useState<ThemePref>(initial);
  const next = ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length];

  function cycle() {
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    const root = document.documentElement;
    if (next === "system") delete root.dataset.theme;
    else root.dataset.theme = next;
    setPref(next);
  }

  return (
    <button
      type="button"
      onClick={cycle}
      className="btn btn-sm gap-1.5"
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[next]}`}
      title={`Theme: ${LABEL[pref]} (click for ${LABEL[next]})`}
    >
      <ThemeIcon pref={pref} />
      {!compact && <span className="hidden font-mono text-[11px] uppercase tracking-wider sm:inline">{LABEL[pref]}</span>}
    </button>
  );
}

function ThemeIcon({ pref }: { pref: ThemePref }) {
  const common = { width: 14, height: 14, viewBox: "0 0 24 24", "aria-hidden": true } as const;
  if (pref === "light") {
    return (
      <svg {...common} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square">
        <circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none" />
        <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" />
      </svg>
    );
  }
  if (pref === "dark") {
    return (
      <svg {...common} fill="currentColor">
        <path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5 8.5 8.5 0 1 0 20.5 14.6z" />
      </svg>
    );
  }
  return (
    <svg {...common} fill="none" stroke="currentColor" strokeWidth="2.5">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" />
    </svg>
  );
}
