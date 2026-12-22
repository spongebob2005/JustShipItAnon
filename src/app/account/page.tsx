import type { Metadata } from "next";
import Link from "next/link";
import { changePassword, emailSetPasswordLink, unlinkGoogle, updateProfile } from "@/app/actions/auth";
import { becomeDeveloper } from "@/app/actions/signup";
import { AppShell } from "@/components/app-shell";
import { StatefulForm, Submit } from "@/components/forms";
import { PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { pendingContactEmail } from "@/lib/contact-email";
import { get } from "@/lib/db";
import { googleEnabled } from "@/lib/google";
import { planOf } from "@/lib/plans";
import { consume } from "@/lib/rate-limit";
import { syncSubscription } from "@/lib/subscriptions";
import { InvoiceDetailsForm, type SavedDetails } from "./invoice-details";
import { PlanSection } from "./plan";
import { TwoStepSection } from "./two-step";

export const metadata: Metadata = { title: "Account" };

/** Result of connecting Google (?google=…), set by the OAuth callback. Fixed messages only. */
const GOOGLE_RESULT: Record<string, { ok: boolean; text: string }> = {
  linked: { ok: true, text: "Google connected. You can now sign in with Google." },
  taken: { ok: false, text: "That Google account is already connected to another login here." },
  failed: { ok: false, text: "Connecting Google didn't finish. Try again." },
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ google?: string; developer?: string; plan?: string; subscription_id?: string }> }) {
  const user = await requireUser(undefined, { allowTemporaryPassword: true });
  const setup = Boolean(user.must_change_password);
  const hasPassword = Boolean(user.has_password);
  const google = googleEnabled();
  const params = await searchParams;
  const result = GOOGLE_RESULT[params.google ?? ""];
  // Back from "Continue with Google" on the sign-up page with an account that is only a client so far.
  const developerOffer = !user.is_developer && params.developer === "offer";
  // Back from Dodo's checkout: check the subscription now instead of waiting for the webhook. The id comes
  // from the address bar, so it only counts if Dodo says it belongs to this account.
  const returned = params.plan === "done";
  let plan = user.is_developer ? await planOf(user.id) : null;
  if (returned && plan?.on && !plan.pro && /^[A-Za-z0-9_-]{1,100}$/.test(params.subscription_id ?? "")) {
    try {
      const busy = await consume([[`pro:return:${user.id}`, { limit: 20, windowMs: 60 * 60_000 }]]);
      if (!busy && (await syncSubscription(params.subscription_id!, user.id))) plan = await planOf(user.id);
    } catch (e) {
      console.error("[plans] could not check a finished checkout:", e instanceof Error ? e.message : e);
    }
  }
  const invoiceDetails = user.is_developer
    ? await get<SavedDetails>(
        "SELECT business_name, contact_email, invoice_address, tax_id, payment_link, payment_note FROM users WHERE id = ?",
        user.id,
      )
    : undefined;
  // The form shows an address still waiting for its click, so saving other fields keeps that request.
  const pendingContact = invoiceDetails ? await pendingContactEmail(user.id) : null;
  const confirmedContact = invoiceDetails?.contact_email ?? null;
  if (invoiceDetails && pendingContact) invoiceDetails.contact_email = pendingContact;

  return (
    <AppShell user={user}>
      <PageHeader kicker={user.email} title="Account" />
      {setup && (
        <p role="alert" className="mb-6 border-2 border-signal bg-signal/10 px-4 py-3 font-semibold">
          You&apos;re signed in with a temporary password. Choose your own below to continue: enter the
          temporary one as your current password.
        </p>
      )}
      {result && (
        <p role="status" className={`mb-6 border-2 bg-card px-4 py-3 text-sm font-semibold ${result.ok ? "border-good text-good" : "border-bad text-bad"}`}>
          {result.text}
        </p>
      )}
      {developerOffer && (
        <p role="status" className="mb-6 border-2 border-signal bg-signal/10 px-4 py-3 font-semibold">
          You already have an account here as a client, so we signed you in to it. To run your own projects too, turn on the
          developer side below.
        </p>
      )}
      <div className="grid items-start gap-6 grid-cols-1 lg:grid-cols-2">
        {!user.is_developer && !setup && (
          <div id="developer" className="scroll-mt-6 lg:col-span-2">
            <Section title="Developer side">
              <StatefulForm action={becomeDeveloper} submit={<Submit pendingText="Turning on…">Turn on the developer side</Submit>}>
                <p className="text-sm text-ink-2">
                  Run your own client projects from this account: invite clients, ship work, send invoices. Your projects with your
                  developers stay as they are, and a switch takes you between the two sides.
                </p>
                <label className="flex items-start gap-3 text-sm">
                  <input name="terms" type="checkbox" required className="mt-1 size-4 shrink-0 accent-[var(--signal)]" />
                  <span>
                    I agree to the <Link href="/terms" target="_blank" className="font-semibold underline underline-offset-2">terms</Link>{" "}
                    for developers.
                  </span>
                </label>
              </StatefulForm>
            </Section>
          </div>
        )}
        {plan?.on && !setup && <PlanSection userId={user.id} plan={plan} returned={returned} />}
        <div className="grid gap-6">
          <Section title="Profile">
            <StatefulForm action={updateProfile} submit={<Submit>Save profile</Submit>}>
              <label className="field">
                <span className="label">Name</span>
                <input name="name" defaultValue={user.name} required maxLength={120} className="input" />
              </label>
              <label className="field">
                <span className="label">Company</span>
                <input name="company" defaultValue={user.company ?? ""} maxLength={160} className="input" />
              </label>
            </StatefulForm>
          </Section>

          {invoiceDetails && (
            <Section title="Invoice details">
              <InvoiceDetailsForm saved={invoiceDetails} name={user.name} pending={pendingContact} confirmed={confirmedContact} needsPassword={hasPassword} />
            </Section>
          )}
        </div>

        <div className="grid gap-6">
          <Section title={setup ? "Choose your password" : hasPassword ? "Change password" : "Set a password"}>
            {!hasPassword && (
              <StatefulForm action={emailSetPasswordLink} submit={<Submit pendingText="Sending…">Email me a link</Submit>}>
                <p className="text-sm text-ink-2">
                  You sign in with Google. To also sign in with {user.email} and a password, we&apos;ll email you a link to set one there.
                </p>
              </StatefulForm>
            )}
            {hasPassword && (
              <StatefulForm action={changePassword} submit={<Submit>Update password</Submit>}>
                <label className="field">
                  <span className="label">{setup ? "Temporary password" : "Current password"}</span>
                  <input name="current" type="password" required autoComplete="current-password" className="input" />
                </label>
                <label className="field">
                  <span className="label">New password (8+ characters)</span>
                  <input name="next" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
                </label>
                <label className="field">
                  <span className="label">Confirm new password</span>
                  <input name="confirm" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
                </label>
              </StatefulForm>
            )}
          </Section>

          {!setup && <TwoStepSection user={user} />}

          {/* Google sign-in skips the two-step code, so accounts with two-step on don't use it. */}
          {!user.two_step && (google || user.google_email) && (
            <Section title="Google sign-in">
              {user.google_email ? (
                <>
                  <p className="text-sm">
                    Connected to <span className="font-semibold">{user.google_email}</span>. Use &ldquo;Continue with Google&rdquo; on the
                    sign-in page.
                  </p>
                  {hasPassword ? (
                    <StatefulForm action={unlinkGoogle} className="mt-4 grid gap-3" submit={<Submit className="btn btn-sm">Disconnect Google</Submit>}>
                      {null}
                    </StatefulForm>
                  ) : (
                    <p className="mt-3 text-sm text-muted">To disconnect Google, set a password first so you can still sign in.</p>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm text-ink-2">Sign in with one click using your Google account. Any Google account works, even one with a different email.</p>
                  <a href="/api/auth/google?link=1" className="btn btn-sm mt-4">Connect Google</a>
                </>
              )}
            </Section>
          )}
        </div>
      </div>
    </AppShell>
  );
}
