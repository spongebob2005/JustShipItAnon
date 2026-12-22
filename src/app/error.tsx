"use client"; // Error boundaries must be Client Components.

import Link from "next/link";
import { useEffect } from "react";
import { site } from "@/content/site";

/**
 * Shown when a page or a form action fails (a checkout Dodo couldn't open, a database hiccup…),
 * in place of Next's bare crash screen. Sits inside the root layout, so the theme and fonts apply.
 * In production the server's message is hidden from the browser; the reference (digest) matches
 * the error in the Vercel runtime logs.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  return (
    <div className="paper-grid grid min-h-dvh place-items-center px-5">
      <div className="card w-full min-w-0 max-w-md p-6 text-center sm:p-8">
        <p className="label">Error 500 · damaged in transit</p>
        <h1 className="display mt-3 text-3xl min-[22.5rem]:text-4xl sm:text-5xl">Something broke.</h1>
        <p className="mt-4 text-ink-2">
          That didn&apos;t go through on our end. Try again; if it keeps happening, email{" "}
          <a href={`mailto:${site.email}`} className="underline [overflow-wrap:anywhere] hover:text-signal-text">{site.email}</a> and say what
          you were doing.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => retry()} className="btn btn-signal">
            Try again
          </button>
          <Link href="/" className="btn btn-ghost">
            Back to home
          </Link>
        </div>
        {digest && <p className="label mt-6 break-all !normal-case">Reference: {digest}</p>}
      </div>
    </div>
  );
}
