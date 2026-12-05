import type { Metadata } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: "JustShipItAnon — you brief it, we ship it", template: "%s · JustShipItAnon" },
  description:
    "A white-label product studio. Fixed-scope sprints, weekly drops, and a live tracking page for every project you send us.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Render every page per request: the CSP nonce (src/proxy.ts) is new each time, and a page
  // prerendered at build time would ship scripts without it, which the browser would block.
  await connection();
  return (
    <html lang="en" className={`${archivo.variable} ${mono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
