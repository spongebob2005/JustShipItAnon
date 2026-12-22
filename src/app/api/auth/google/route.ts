import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { encodeFlow, GOOGLE_COOKIE, GOOGLE_COOKIE_PATH, googleEnabled, startGoogleFlow } from "@/lib/google";
import { safeRedirectPath } from "@/lib/security";

/**
 * "Continue with Google": remember a one-time state, then send the browser to Google.
 * With ?link=1 a signed-in user connects Google to their account instead (from the Account page).
 * With ?signup=1 (the developer sign-up page) it may create a developer account, so the terms box must be ticked.
 */
export async function GET(request: NextRequest) {
  if (!googleEnabled()) redirect("/login?error=google_off");
  const me = await getUser();
  // Accounts with two-step sign-in on don't use Google: it would skip the code (see the callback).
  if (me?.two_step) redirect("/account");
  const params = request.nextUrl.searchParams;
  const link = params.get("link") === "1" && Boolean(me);
  const signup = params.get("signup") === "1" && !me;
  if (signup && params.get("terms") !== "1") redirect("/signup?error=terms");
  const next = safeRedirectPath(params.get("next"), "");
  const { url, flow } = startGoogleFlow(`${await appUrl()}/api/auth/google/callback`, next, link, signup);
  (await cookies()).set(GOOGLE_COOKIE, encodeFlow(flow), {
    httpOnly: true,
    // Lax: sent on Google's top-level redirect back to us, not on cross-site subrequests.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: GOOGLE_COOKIE_PATH,
    maxAge: 600,
  });
  redirect(url);
}
