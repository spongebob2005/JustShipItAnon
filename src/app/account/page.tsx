import type { Metadata } from "next";
import { changePassword, updateProfile } from "@/app/actions/auth";
import { AppShell } from "@/components/app-shell";
import { StatefulForm, Submit } from "@/components/forms";
import { PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <PageHeader kicker={user.email} title="Account" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Profile">
          <StatefulForm action={updateProfile} submit={<Submit>Save profile</Submit>}>
            <label className="field">
              <span className="label">Name</span>
              <input name="name" defaultValue={user.name} required className="input" />
            </label>
            <label className="field">
              <span className="label">Company</span>
              <input name="company" defaultValue={user.company ?? ""} className="input" />
            </label>
          </StatefulForm>
        </Section>
        <Section title="Change password">
          <StatefulForm action={changePassword} submit={<Submit>Update password</Submit>}>
            <label className="field">
              <span className="label">Current password</span>
              <input name="current" type="password" required autoComplete="current-password" className="input" />
            </label>
            <label className="field">
              <span className="label">New password (8+ characters)</span>
              <input name="next" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </label>
            <label className="field">
              <span className="label">Confirm new password</span>
              <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
            </label>
          </StatefulForm>
        </Section>
      </div>
    </AppShell>
  );
}
