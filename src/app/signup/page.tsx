import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { getUser, homeFor } from "@/lib/auth";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create a developer account" };

export default async function SignUpPage() {
  const user = await getUser();
  if (user) redirect(homeFor(user));
  return (
    <AuthFrame
      title="Create a developer account"
      intro="Run your client projects here: milestones, deliverables, messages and invoices. Free while we're getting started."
    >
      <div className="mt-8">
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
