import { appUrl } from "./config";
import { renderEmail, sendEmail } from "./email";
import { issueToken } from "./tokens";

/** How long the links below work. */
export const VERIFY_TTL_MS = 24 * 60 * 60_000;
export const RESET_TTL_MS = 60 * 60_000;

type Person = { id: number; email: string; name: string };
const first = (name: string) => name.split(" ")[0];

/**
 * The link for a new sign-up. It goes to an address nobody has confirmed yet, so it repeats nothing
 * typed into the form (not even the name): the sign-up form can't be used to send someone else a message.
 */
export async function sendSignupLink(email: string, token: string) {
  const url = `${await appUrl()}/verify?token=${token}`;
  await sendEmail({
    ...renderEmail({
      to: email,
      subject: "Confirm your email for JustShipItAnon",
      heading: "Confirm your email",
      paragraphs: [
        "Hi there,",
        "Someone asked to create a JustShipItAnon account with this address. If it was you, confirm it below to finish. The link works for 24 hours.",
        "If it wasn't you, ignore this email and no account is created.",
      ],
      cta: { label: "Confirm my email", url },
    }),
    secret: url,
  });
}

/** Emails a fresh "confirm your email" link to an existing account. */
export async function sendVerifyLink(user: Person) {
  const url = `${await appUrl()}/verify?token=${await issueToken(user.id, "verify", VERIFY_TTL_MS)}`;
  await sendEmail({
    ...renderEmail({
      to: user.email,
      subject: "Confirm your email for JustShipItAnon",
      heading: "Confirm your email",
      paragraphs: [
        `Hi ${first(user.name)},`,
        "Confirm this address to finish setting up your JustShipItAnon account. The link works for 24 hours.",
        "If you didn't sign up, ignore this email and nothing happens.",
      ],
      cta: { label: "Confirm my email", url },
    }),
    secret: url,
    evenIfSuspended: true,
  });
}

/** Emails a fresh "choose a new password" link. Earlier ones stop working. */
export async function sendResetLink(user: Person) {
  const url = `${await appUrl()}/reset?token=${await issueToken(user.id, "reset", RESET_TTL_MS)}`;
  await sendEmail({
    ...renderEmail({
      to: user.email,
      subject: "Choose a new password for JustShipItAnon",
      heading: "Choose a new password",
      paragraphs: [
        `Hi ${first(user.name)},`,
        "Use the link below to choose a password for your JustShipItAnon account. It works once, for one hour, and signs you out everywhere else.",
        "If you didn't ask for this, ignore this email: your password stays as it is.",
      ],
      cta: { label: "Choose a password", url },
    }),
    secret: url,
    evenIfSuspended: true,
  });
}
