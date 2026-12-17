"use client"; // Error boundaries must be Client Components.

import "./globals.css";

/**
 * Last resort: replaces the whole document when the root layout itself fails, so it brings its own
 * <html> and <body>. The theme cookie isn't read here; colours follow the OS setting (globals.css).
 * Every other error is handled by app/error.tsx inside the normal layout.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <title>Something broke · JustShipItAnon</title>
        <div className="paper-grid grid min-h-dvh place-items-center px-5">
          <div className="card w-full min-w-0 max-w-md p-6 text-center sm:p-8">
            <p className="label">Error 500 · damaged in transit</p>
            <h1 className="display mt-3 text-3xl min-[22.5rem]:text-4xl sm:text-5xl">Something broke.</h1>
            <p className="mt-4 text-ink-2">The site hit a problem loading this page. Try again in a moment.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => retry()} className="btn btn-signal">
                Try again
              </button>
              {/* A full page load, not a client navigation: the root layout is what failed. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="btn btn-ghost">
                Back to home
              </a>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
