import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { getUser, homeFor } from "@/lib/auth";
import { googleEnabled } from "@/lib/google";
import { safeRedirectPath } from "@/lib/security";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** What went wrong on the way back from Google (?error=…). Fixed messages: nothing from the URL is shown. */
const GOOGLE_ERRORS: Record<string, string> = {
  google_no_account: "No account uses that Google email. Sign in with your email and password, or with the Google account you used before.",
  google_mismatch: "This account is linked to a different Google account. Use that one, or sign in with your password.",
  google_unverified: "Google hasn't verified that email address yet, so it can't be used to sign in.",
  google_failed: "Google sign-in didn't finish. Try again, or sign in with your password.",
  google_off: "Google sign-in isn't set up here. Sign in with your email and password.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; confirmed?: string; reset?: string }> }) {
  const user = await getUser();
  if (user) redirect(homeFor(user));
  const { next: rawNext, error, confirmed, reset } = await searchParams;
  const next = safeRedirectPath(rawNext, "");
  const google = googleEnabled();
  const errorText = error ? GOOGLE_ERRORS[error] : undefined;

  return (
    <AuthFrame title="Sign in" intro="Developers: your projects and clients. Clients: your projects, reviews and invoices.">
      {(confirmed || reset) && !errorText && (
        <p role="status" className="mt-6 border-2 border-good bg-card px-3 py-2 text-sm text-good">
          {reset ? "Password changed. Sign in with the new one." : "Email confirmed. Sign in to carry on."}
        </p>
      )}
      {errorText && (
        <p role="alert" className="mt-6 border-2 border-bad bg-card px-3 py-2 text-sm text-bad">{errorText}</p>
      )}

      {google && (
        <>
          <a
            href={`/api/auth/google${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="btn mt-8 w-full gap-3 !bg-white py-3 text-base !text-[#141311]"
          >
            <GoogleMark />
            Continue with Google
          </a>
          <div className="my-6 flex items-center gap-3 text-sm text-muted">
            <span className="h-0.5 flex-1 bg-line" />
            or use your email
            <span className="h-0.5 flex-1 bg-line" />
          </div>
        </>
      )}

      <div className={google ? "" : "mt-8"}>
        <LoginForm next={next} />
      </div>

      <p className="mt-10 border-t-2 border-line pt-5 text-sm text-ink-2">
        New here?{" "}
        <Link href="/signup" className="font-semibold underline underline-offset-2 hover:text-signal">Create a developer account</Link>.
        Clients get an invite from their developer.
      </p>
    </AuthFrame>
  );
}

/** Google's "G" mark, as their sign-in branding guidelines ask. */
export function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}
