import crypto from "node:crypto";

/**
 * "Continue with Google" (OpenID Connect, authorization code flow with PKCE).
 *
 * Google only proves who someone is. A sign-in is matched to an existing account (only the sign-up
 * pages may create one): by the Google account linked at a previous sign-in, or else by
 * the (Google-verified) email address. See app/api/auth/google/callback.
 *
 * Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (Google Cloud → APIs & Services → Credentials →
 * OAuth client ID → Web application), with this authorized redirect URI:
 *   {APP_URL}/api/auth/google/callback
 */

export const googleEnabled = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

// Overridable only so the flow can be tested against a local stand-in; never set these in production.
const AUTHORIZE_URL = () => process.env.GOOGLE_OAUTH_AUTHORIZE_URL || "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = () => process.env.GOOGLE_OAUTH_TOKEN_URL || "https://oauth2.googleapis.com/token";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export const GOOGLE_COOKIE = "jsia_google";
export const GOOGLE_COOKIE_PATH = "/api/auth/google";

/** What we remember between sending someone to Google and their return (in an httpOnly cookie, 10 minutes). */
/**
 * `link`: a signed-in user is connecting Google to their account (from Account), not signing in.
 * `signup`: started from the developer sign-up page, after ticking the terms: may create an account.
 * `client`: that account is a client's, not a developer's.
 */
export type GoogleFlow = { state: string; verifier: string; nonce: string; next: string; link: boolean; signup: boolean; client: boolean };

/** The page a Google sign-up started from, to go back to when it can't finish. */
export const signupPage = (f: { client: boolean; next: string }) => (!f.client ? "/signup" : f.next === "/request" ? "/request" : "/signup/client");

const random = () => crypto.randomBytes(32).toString("base64url");

export function startGoogleFlow(redirectUri: string, next: string, link = false, signup = false, client = false): { url: string; flow: GoogleFlow } {
  const flow: GoogleFlow = { state: random(), verifier: random(), nonce: random(), next, link, signup, client };
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: crypto.createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return { url: `${AUTHORIZE_URL()}?${params}`, flow };
}

export const encodeFlow = (flow: GoogleFlow) => Buffer.from(JSON.stringify(flow)).toString("base64url");

export function decodeFlow(value: string | undefined): GoogleFlow | null {
  if (!value) return null;
  try {
    const f = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    return typeof f.state === "string" && typeof f.verifier === "string" && typeof f.nonce === "string" && typeof f.next === "string"
      ? { ...f, link: f.link === true, signup: f.signup === true, client: f.client === true }
      : null;
  } catch {
    return null;
  }
}

const sameString = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export type GoogleIdentity = { sub: string; email: string; emailVerified: boolean; name: string | null };

export class GoogleSignInError extends Error {}

/**
 * Checks the state, swaps the code for an ID token, and validates it.
 * The token comes straight from Google's token endpoint over TLS, authenticated with our client secret,
 * so (per OpenID Connect Core 3.1.3.7) its signature needn't be re-checked; issuer, audience, expiry
 * and nonce still are.
 */
export async function finishGoogleFlow(params: URLSearchParams, flow: GoogleFlow | null, redirectUri: string): Promise<GoogleIdentity> {
  const state = params.get("state") ?? "";
  const code = params.get("code") ?? "";
  if (!flow || !state || !sameString(state, flow.state)) throw new GoogleSignInError("state mismatch (expired or forged sign-in attempt)");
  if (params.get("error")) throw new GoogleSignInError(`Google returned ${params.get("error")}`);
  if (!code) throw new GoogleSignInError("no authorization code");

  const res = await fetch(TOKEN_URL(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: flow.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new GoogleSignInError(`token exchange failed (${res.status})`);
  const { id_token } = (await res.json()) as { id_token?: string };
  const payload = id_token?.split(".")[1];
  if (!payload) throw new GoogleSignInError("no ID token");

  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new GoogleSignInError("unreadable ID token");
  }
  const now = Math.floor(Date.now() / 1000);
  if (!ISSUERS.includes(String(claims.iss))) throw new GoogleSignInError("wrong issuer");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(process.env.GOOGLE_CLIENT_ID)) throw new GoogleSignInError("wrong audience");
  if (typeof claims.exp !== "number" || claims.exp < now) throw new GoogleSignInError("expired ID token");
  if (typeof claims.nonce !== "string" || !sameString(claims.nonce, flow.nonce)) throw new GoogleSignInError("nonce mismatch");
  if (typeof claims.sub !== "string" || typeof claims.email !== "string") throw new GoogleSignInError("missing account details");

  return {
    sub: claims.sub,
    email: claims.email.trim(),
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name: typeof claims.name === "string" ? claims.name : null,
  };
}
