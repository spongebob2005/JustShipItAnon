import { googleEnabled } from "@/lib/google";
import { GoogleSignUp } from "./google-signup";
import { SignUpForm } from "./signup-form";

/** What went wrong (?error=…), from Google or the terms box. Fixed messages: nothing from the URL is shown. */
const ERRORS: Record<string, string> = {
  terms: "Tick the box to agree to the terms and privacy notice first.",
  google_failed: "Google sign-up didn't finish. Try again, or sign up with your email below.",
  google_unverified: "Google hasn't verified that email address yet, so it can't be used to sign up.",
  google_no_account: "That Google email belongs to an account that signs in with two-step. Sign in with your password instead.",
  google_mismatch: "That email's account is connected to a different Google account. Use that one, or sign in with your password.",
  google_busy: "Too many new accounts from this network in the last hour. Try again later.",
};

/** Google first (it needs no email from us), then the form. Shared by both sign-up pages and the page that sends a brief. */
export function SignUpChoices({ kind, error, request = false }: { kind: "developer" | "client"; error?: string; request?: boolean }) {
  const problem = ERRORS[error ?? ""];
  const google = googleEnabled();
  return (
    <>
      {problem && <p role="alert" className="mt-6 border-2 border-bad bg-card px-3 py-2 text-sm text-bad">{problem}</p>}
      {google && (
        <>
          <GoogleSignUp kind={kind} next={request ? "/request" : undefined} />
          <div className="my-6 flex items-center gap-3 text-sm text-muted">
            <span className="h-0.5 flex-1 bg-line" />
            or use your email
            <span className="h-0.5 flex-1 bg-line" />
          </div>
        </>
      )}
      <div className={google ? "" : "mt-8"}>
        <SignUpForm kind={kind} request={request} />
      </div>
    </>
  );
}
