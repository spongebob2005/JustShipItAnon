import QRCode from "qrcode";
import { confirmTwoStep, disableTwoStep, startTwoStep } from "@/app/actions/auth";
import { StatefulForm, Submit } from "@/components/forms";
import { Section } from "@/components/ui";
import { get } from "@/lib/db";
import { formatSecret, otpauthUri } from "@/lib/totp";
import type { User } from "@/lib/types";

/** Two-step changes ask for the password as well as a code (see checkCurrentPassword in actions/auth.ts). */
function CodeInput() {
  return (
    <>
      <label className="field">
        <span className="label">Current password</span>
        <input name="password" type="password" required autoComplete="current-password" className="input" />
      </label>
      <label className="field">
        <span className="label">6-digit code from the app</span>
        <input
          name="code"
          required
          inputMode="numeric"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          autoComplete="one-time-code"
          className="input font-mono tracking-[0.3em]"
        />
      </label>
    </>
  );
}

/** Account → Two-step sign-in, for the studio account only. */
export async function TwoStepSection({ user }: { user: User }) {
  if (user.two_step) {
    return (
      <Section title="Two-step sign-in">
        <p className="mb-4 text-sm">
          <span className="font-semibold text-good">On.</span> Every sign-in needs your password and a code from your authenticator app.
        </p>
        <StatefulForm action={disableTwoStep} submit={<Submit className="btn btn-sm">Turn off</Submit>}>
          <CodeInput />
        </StatefulForm>
      </Section>
    );
  }

  const pending = (await get<{ totp_pending: string | null }>("SELECT totp_pending FROM users WHERE id = ?", user.id))?.totp_pending;
  if (!pending) {
    return (
      <Section title="Two-step sign-in">
        <p className="mb-4 text-sm text-ink-2">
          Off. Turn it on so a stolen password isn&apos;t enough: each sign-in will also need a 6-digit code from an app on your
          phone (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).
        </p>
        <StatefulForm action={startTwoStep} submit={<Submit>Set up</Submit>}>{null}</StatefulForm>
      </Section>
    );
  }

  const uri = otpauthUri(pending, user.email);
  const svg = await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return (
    <Section title="Two-step sign-in: finish setup">
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-ink-2">
        <li>In your authenticator app, add an account and scan this code.</li>
        <li>Type the 6-digit code it shows below, then press Turn on.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL generated on the server */}
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} alt="QR code for your authenticator app" width={192} height={192} className="mb-3 border-2 border-ink bg-white p-2" />
      <p className="label">Can&apos;t scan? Enter this key in the app</p>
      <code className="mb-4 block break-all border-2 border-ink bg-card px-2 py-1 font-mono text-sm">{formatSecret(pending)}</code>
      <StatefulForm action={confirmTwoStep} submit={<Submit>Turn on</Submit>}>
        <CodeInput />
      </StatefulForm>
    </Section>
  );
}
