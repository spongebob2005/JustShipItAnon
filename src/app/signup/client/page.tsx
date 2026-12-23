import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth-frame";
import { getUser } from "@/lib/auth";
import { SignUpChoices } from "../choices";

export const metadata: Metadata = { title: "Create a client account" };

export default async function ClientSignUpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getUser()) redirect("/portal");
  return (
    <AuthFrame title="Create a client account" intro="Follow your projects, review work, send messages and pay invoices in one place. Always free for clients.">
      <SignUpChoices kind="client" error={(await searchParams).error} />
      <p className="mt-10 border-t-2 border-line pt-5 text-sm text-ink-2">
        Already have an account? <Link href="/login" className="font-semibold underline underline-offset-2 hover:text-signal-text">Sign in</Link>. Are you
        a developer? <Link href="/signup" className="font-semibold underline underline-offset-2 hover:text-signal-text">Create a developer account</Link>.
      </p>
    </AuthFrame>
  );
}
