import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser, homeFor } from "@/lib/auth";
import { safeRedirectPath } from "@/lib/security";
import { Logo } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await getUser();
  if (user) redirect(homeFor(user.role));
  const { next } = await searchParams;
  const showDemo = process.env.NODE_ENV !== "production";

  return (
    <div className="paper-grid grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="relative">
          <div className="absolute inset-0 translate-x-2.5 translate-y-2.5 bg-ink" aria-hidden />
          <div className="relative border-2 border-ink bg-card p-6">
            <p className="label">Client & studio portal</p>
            <h1 className="display mt-2 text-3xl">Log in</h1>
            <LoginForm next={safeRedirectPath(next, "")} />
          </div>
        </div>
        {showDemo && (
          <div className="mt-8 border-2 border-dashed border-ink-2 bg-paper p-4 text-xs">
            <p className="label mb-2 !text-ink">Demo accounts (dev only)</p>
            <p className="font-mono">Studio: admin@justshipitanon.dev / shipit-admin</p>
            <p className="font-mono">Client: client@example.com / shipit-client</p>
          </div>
        )}
      </div>
    </div>
  );
}
