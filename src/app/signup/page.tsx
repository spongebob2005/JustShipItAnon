import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { getUser, homeFor } from "@/lib/auth";
import { directoryEnabled } from "@/lib/config";
import { SignUpChoices } from "./choices";

export const metadata: Metadata = { title: "Create a developer account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getUser();
  if (user) redirect(homeFor(user));
  return (
    <AuthFrame
      title="Create a developer account"
      intro="Run your client projects here: milestones, deliverables, messages and invoices. Free to start."
    >
      <SignUpChoices kind="developer" error={(await searchParams).error} />
      <p className="mt-10 border-t-2 border-line pt-5 text-sm text-ink-2">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold underline underline-offset-2 hover:text-signal-text">Sign in</Link>. Clients join
        from their developer&apos;s page or an invite
        {directoryEnabled() && <>, or <Link href="/signup/client" className="font-semibold underline underline-offset-2 hover:text-signal-text">create a client account</Link></>}.
      </p>
    </AuthFrame>
  );
}
