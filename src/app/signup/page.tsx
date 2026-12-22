import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { getUser, homeFor } from "@/lib/auth";
import { googleEnabled } from "@/lib/google";
import { GoogleSignUp } from "./google-signup";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create a developer account" };

/** What went wrong (?error=…), from Google or the terms box. Fixed messages: nothing from the URL is shown. */
const ERRORS: Record<string, string> = {
  terms: "Tick the box to agree to the terms and privacy notice first.",
  google_failed: "Google sign-up didn't finish. Try again, or sign up with your email below.",
  google_unverified: "Google hasn't verified that email address yet, so it can't be used to sign up.",
  google_no_account: "That Google email belongs to an account that signs in with two-step. Sign in with your password instead.",
  google_mismatch: "That email's account is connected to a different Google account. Use that one, or sign in with your password.",
  google_busy: "Too many new accounts from this network in the last hour. Try again later.",
};

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getUser();
  if (user) redirect(homeFor(user));
  const error = ERRORS[(await searchParams).error ?? ""];
  return (
    <AuthFrame
      title="Create a developer account"
      intro="Run your client projects here: milestones, deliverables, messages and invoices. Free while we're getting started."
    >
      {error && <p role="alert" className="mt-6 border-2 border-bad bg-card px-3 py-2 text-sm text-bad">{error}</p>}
      {googleEnabled() && (
        <>
          <GoogleSignUp />
          <div className="my-6 flex items-center gap-3 text-sm text-muted">
            <span className="h-0.5 flex-1 bg-line" />
            or use your email
            <span className="h-0.5 flex-1 bg-line" />
          </div>
        </>
      )}
      <div className={googleEnabled() ? "" : "mt-8"}>
        <SignUpForm />
      </div>
      <p className="mt-10 border-t-2 border-line pt-5 text-sm text-ink-2">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold underline underline-offset-2 hover:text-signal">Sign in</Link>. Clients join
        through an invite from their developer.
      </p>
    </AuthFrame>
  );
}
