import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { site } from "@/content/site";
import { getUser, homeFor, SUSPENDED_COOKIE } from "@/lib/auth";
import { googleEnabled } from "@/lib/google";
import { safeRedirectPath } from "@/lib/security";
import { GoogleMark } from "@/components/google-mark";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** What went wrong on the way back from Google (?error=…). Fixed messages: nothing from the URL is shown. */
const GOOGLE_ERRORS: Record<string, string> = {
  google_no_account:
    "No account uses that Google email. Developers can create one from Sign up; clients join from their developer's page or an invite.",
  google_mismatch: "This account is linked to a different Google account. Use that one, or sign in with your password.",
  google_unverified: "Google hasn't verified that email address yet, so it can't be used to sign in.",
  google_failed: "Google sign-in didn't finish. Try again, or sign in with your password.",
  google_off: "Google sign-in isn't set up here. Sign in with your email and password.",
};

/** After confirming a sign-up that came with a project brief (?request=…). */
const CONFIRMED: Record<string, string> = {
  sent: "Email confirmed, and your request is sent. Sign in to follow it.",
  kept: "Email confirmed, but your request wasn't sent: the developer may have stopped taking projects. Sign in to see it.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; confirmed?: string; reset?: string; request?: string }> }) {
  const user = await getUser();
  if (user) redirect(homeFor(user));
  const { next: rawNext, error, confirmed, reset, request } = await searchParams;
  const next = safeRedirectPath(rawNext, "");
  const google = googleEnabled();
  const suspended = error === "suspended" ? (await cookies()).get(SUSPENDED_COOKIE)?.value : undefined;
  const errorText = error ? GOOGLE_ERRORS[error] : undefined;

  return (
    <AuthFrame title="Sign in" intro="Developers: your projects and clients. Clients: your projects, reviews and invoices.">
      {(confirmed || reset) && !errorText && (
        <p role="status" className="mt-6 border-2 border-good bg-card px-3 py-2 text-sm text-good">
          {reset ? "Password changed. Sign in with the new one." : (CONFIRMED[request ?? ""] ?? "Email confirmed. Sign in to carry on.")}
        </p>
      )}
      {error === "suspended" && (
        <div role="alert" className="mt-6 grid gap-2 border-2 border-bad bg-card px-3 py-2 text-sm text-bad [overflow-wrap:anywhere]">
          <p className="font-semibold">This account is suspended.</p>
          {suspended && <p>{suspended}</p>}
          <p>If you think this is a mistake, write to <a href={`mailto:${site.email}`} className="font-semibold underline underline-offset-2">{site.email}</a>.</p>
        </div>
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
        <Link href="/signup" className="font-semibold underline underline-offset-2 hover:text-signal-text">Create a developer account</Link>.
        Clients join from their developer&apos;s page or an invite.
      </p>
    </AuthFrame>
  );
}

/** Google's "G" mark, as their sign-in branding guidelines ask. */
