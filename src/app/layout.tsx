import type { Metadata, Viewport } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

/** Phone browser bar matches the page's paper colour, light or dark (follows the OS setting). */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2eee4" },
    { media: "(prefers-color-scheme: dark)", color: "#141311" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: "JustShipItAnon — a client portal for freelance developers", template: "%s · JustShipItAnon" },
  description:
    "Invite your clients, ship every build to their project page, and let them approve it and pay your invoice directly. Free to start.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Render every page per request: the CSP nonce (src/proxy.ts) is new each time, and a page
  // prerendered at build time would ship scripts without it, which the browser would block.
  await connection();
  // Light / dark choice from the theme cookie; none means follow the OS (see globals.css).
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${archivo.variable} ${mono.variable}`} data-theme={theme === "system" ? undefined : theme}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
