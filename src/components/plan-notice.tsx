import Link from "next/link";
import { FREE_ACTIVE_PROJECTS } from "@/lib/plans";

/** Shown where a Free developer at the limit would start or reopen a project. */
export function LimitNotice() {
  return (
    <p role="status" className="mb-6 max-w-3xl border-2 border-signal bg-signal/10 px-4 py-3 text-sm font-semibold">
      You have {FREE_ACTIVE_PROJECTS} or more active projects, the most the Free plan runs at once. Ship one or put it on hold to make room, or{" "}
      <Link href="/account#plan" className="underline underline-offset-2 hover:text-signal-text">upgrade to Pro</Link> for no limit.
    </p>
  );
}
