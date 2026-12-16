/**
 * Light / dark mode preference. Stored in a plain cookie so the server can render the right theme
 * on the first paint (no flash, and no inline script to clear with the CSP). "system" means no
 * cookie value: the page follows the OS setting (globals.css: color-scheme + light-dark() colours).
 * Safe to import from client components: no server-only APIs here.
 */
export const THEME_COOKIE = "theme";

export type ThemePref = "system" | "light" | "dark";

export function parseTheme(value: string | undefined): ThemePref {
  return value === "light" || value === "dark" ? value : "system";
}
