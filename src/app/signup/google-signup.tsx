"use client";

import Link from "next/link";
import { useState } from "react";
import { GoogleMark } from "@/components/google-mark";

/**
 * "Continue with Google" on the sign-up page. A link, not a form: the page's security policy only lets
 * forms go to this site, and browsers apply that to the redirect to Google too. It stays off until the
 * terms box is ticked; the server checks `terms=1` as well.
 */
export function GoogleSignUp({ kind, next }: { kind: "developer" | "client"; next?: string }) {
  const [agreed, setAgreed] = useState(false);
  const [nudge, setNudge] = useState(false);
  return (
    <div className="mt-8 grid gap-3">
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => {
            setAgreed(e.target.checked);
            setNudge(false);
          }}
          className="mt-1 size-4 shrink-0 accent-[var(--signal)]"
        />
        <span>
          I agree to the <Link href="/terms" target="_blank" className="font-semibold underline underline-offset-2">terms</Link> and
          the <Link href="/privacy" target="_blank" className="font-semibold underline underline-offset-2">privacy notice</Link>.
        </span>
      </label>
      <a
        href={`/api/auth/google?signup=1&terms=1${kind === "client" ? "&client=1" : ""}${next ? `&next=${encodeURIComponent(next)}` : ""}`}
        aria-disabled={!agreed}
        onClick={(e) => {
          if (!agreed) {
            e.preventDefault();
            setNudge(true);
          }
        }}
        className={`btn w-full gap-3 !bg-white py-3 text-base !text-[#141311] ${agreed ? "" : "opacity-60"}`}
      >
        <GoogleMark />
        Continue with Google
      </a>
      {nudge && (
        <p role="alert" className="text-sm text-bad">
          Tick the box to agree to the terms first.
        </p>
      )}
    </div>
  );
}
