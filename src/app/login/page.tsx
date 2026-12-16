import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShipmentTrack } from "@/components/shipment-track";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/ui";
import { getUser, homeFor } from "@/lib/auth";
import { googleEnabled } from "@/lib/google";
import { safeRedirectPath } from "@/lib/security";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** What went wrong on the way back from Google (?error=…). Fixed messages: nothing from the URL is shown. */
const GOOGLE_ERRORS: Record<string, string> = {
  google_no_account: "No account uses that Google email. Sign in with the email the studio invited, or ask them to add this one.",
  google_mismatch: "This account is linked to a different Google account. Use that one, or sign in with your password.",
  google_unverified: "Google hasn't verified that email address yet, so it can't be used to sign in.",
  google_failed: "Google sign-in didn't finish. Try again, or sign in with your password.",
  google_off: "Google sign-in isn't set up here. Sign in with your email and password.",
};

const SAMPLE_ROUTE = [
  { title: "Brief", done: true },
  { title: "Design", done: true },
  { title: "Build", done: false },
  { title: "Review", done: false },
  { title: "Ship", done: false },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const user = await getUser();
  if (user) redirect(homeFor(user.role));
  const { next: rawNext, error } = await searchParams;
  const next = safeRedirectPath(rawNext, "");
  const google = googleEnabled();
  const errorText = error ? GOOGLE_ERRORS[error] : undefined;

  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[1fr_minmax(28rem,36rem)]">
      <section className="band relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-paper lg:flex" aria-hidden>
        <Logo invert />
        <div className="max-w-xl">
          <p className="display text-5xl xl:text-6xl">Your project, stop by stop.</p>
          <p className="mt-6 max-w-md text-paper/70">
            See what&apos;s shipped, what&apos;s being built now and when it lands. Approve work, message the team and pay
            invoices in one place.
          </p>
          <div className="mt-14 max-w-lg">
            <ShipmentTrack stops={SAMPLE_ROUTE} dark />
          </div>
        </div>
        <span className="hazard h-2 w-24" />
      </section>

      <main className="paper-grid relative flex flex-col justify-center px-5 py-12 sm:px-12">
        <div className="absolute right-5 top-5">
          <ThemeToggle initial={parseTheme((await cookies()).get(THEME_COOKIE)?.value)} />
        </div>
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-10 lg:hidden"><Logo /></div>
          <h1 className="display text-4xl">Sign in</h1>
          <p className="mt-3 text-ink-2">Track your project, review deliverables and pay invoices.</p>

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
            New here? Accounts come with a project.{" "}
            <Link href="/start" className="font-semibold underline underline-offset-2 hover:text-signal">Send us a brief</Link> and
            we&apos;ll set you up.
          </p>
        </div>
      </main>
    </div>
  );
}

/** Google's "G" mark, as their sign-in branding guidelines ask. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}
