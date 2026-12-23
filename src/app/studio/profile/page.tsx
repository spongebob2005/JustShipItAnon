import type { Metadata } from "next";
import Link from "next/link";
import { CopyLink } from "@/components/copy-link";
import { PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { appUrl, currency } from "@/lib/config";
import { MAX_LINKS, profileOf } from "@/lib/profiles";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const dev = await requireUser("studio");
  const [profile, base] = await Promise.all([profileOf(dev.id), appUrl()]);
  return (
    <>
      <PageHeader kicker="Your public page" title="Profile" />
      <div className="grid items-start gap-8 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Section title="What people see">
          <ProfileForm saved={profile} base={base.replace(/^https?:\/\//, "")} currency={currency()} maxLinks={MAX_LINKS} />
        </Section>
        <Section title="Share it">
          {profile?.public ? (
            <div className="grid gap-3 text-sm">
              <CopyLink url={`${base}/d/${profile.handle}`} />
              <p className="text-ink-2">Put it in your bio, email signature or posts. People can send you a project request from it.</p>
              <div><Link href={`/d/${profile.handle}`} className="btn btn-sm">View my page</Link></div>
            </div>
          ) : (
            <p className="text-sm text-ink-2">Your profile is off. Fill it in and make it public to get a link you can share.</p>
          )}
          <p className="mt-4 border-t-2 border-line pt-3 text-xs text-muted">
            It shows your business name from <Link href="/account" className="underline">Account</Link>, or your own name if you haven&apos;t set one. Your
            email address is never shown.
          </p>
        </Section>
      </div>
    </>
  );
}
