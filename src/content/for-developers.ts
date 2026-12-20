/**
 * Copy for the hidden developer pitch page (/for-developers).
 * It tests whether freelance developers want the portal before it's built further:
 * no price, nothing for sale, replies by email only. Checked by scripts/pitch-check.ts.
 */
import { site } from "./site";

export type PitchImage = { src: string; alt: string; width: number; height: number };
export type PitchStep = { step: string; body: string; today: boolean; image?: PitchImage };

export const pitch = {
  metaTitle: "A client portal that knows how developers ship",
  metaDescription:
    "Every preview build lands in your client's portal. They approve it, the milestone is invoiced, and they pay you. Help shape it before it's finished.",

  kicker: "// For freelance developers · early idea",
  headline: "Your client sees every build. Approves it. Pays for it. In one place.",
  subhead:
    "A client portal built around how developers actually ship: preview builds in, approvals and paid invoices out. Part of it already runs in our own client portal (it isn't open to other developers yet), part is still being built, and your answers decide what comes next.",

  problem: {
    title: "One client project, four tools, endless email.",
    tools: [
      "Preview links from Vercel or Netlify, pasted into email",
      "A feedback tool so the client can comment on the page",
      "An invoicing tool to bill each milestone",
      "Email threads to tie it together: \u201cnew link\u201d, \u201capproved?\u201d, \u201cinvoice attached\u201d",
    ],
    body: "None of these know about each other. Feedback tools don't bill, invoicing tools don't know what a preview build is, and you're the glue.",
  },

  loop: [
    {
      step: "You push code",
      body: "Work on a branch the way you already do. Every preview build from GitHub, Vercel or Netlify becomes a new version for your client, with nothing to upload or paste.",
      today: false,
    },
    {
      step: "The build shows up in your client's portal",
      body: "Each project has a tracking page: milestones as a route, every version of every deliverable kept side by side, so v2 sits right next to v1.",
      today: true,
      image: { src: "/for-developers/review.png", alt: "Two versions of a staging build side by side: v2 awaiting review with Approve and Request changes buttons, v1 with the client's change request", width: 790, height: 450 },
    },
    {
      step: "Your client reviews it without making an account",
      body: "They open the link from an email, see the live preview, and approve it or request changes with a note. No password, no sign-up.",
      today: false,
    },
    {
      step: "The milestone is invoiced in the same portal",
      body: "The invoice sits next to the work it's for, so billing follows the approval instead of chasing it. Today you send it in one click; next, approving a milestone drafts it for you.",
      today: true,
      image: { src: "/for-developers/tracking.png", alt: "A project tracking page: milestones drawn as a route, and a Needs you box with a deliverable to review and a milestone invoice to pay", width: 984, height: 654 },
    },
    {
      step: "Your client pays you directly",
      body: "The invoice links to your own way of getting paid, such as Razorpay, PayPal, Stripe or a bank transfer, so the money goes straight to you. You mark it paid and the portal keeps the record.",
      today: false,
    },
  ] satisfies PitchStep[] as PitchStep[],

  worksTodayLabel: "Works today (in our own client portal, not open to other developers yet)",
  worksToday: [
    "A client portal with a tracking page for every project",
    "Versioned deliverables (v1, v2, v3\u2026) kept side by side",
    "Approve or request changes with a note, in one click",
    "Invoices in the portal, next to the work they're for",
    "Email notifications for every ship, review and invoice",
  ],
  buildingNext: [
    "Preview builds from GitHub, Vercel or Netlify appear as new versions by themselves",
    "A review page that opens from an email link, with no account for the client",
    "Approving a milestone drafts its invoice automatically",
    "Payments straight to you through your own payment link",
  ],

  audience: [
    "Solo freelance web developers and studios of two to five people",
    "Who build on GitHub with Vercel or Netlify previews",
    "Who work with non-technical clients: founders and small businesses",
    "Who bill fixed-price projects by milestone",
  ],

  questions: [
    "What do you use today to share builds, collect feedback and bill a client?",
    "What's the most annoying part of that?",
    "Would you pay monthly for one tool that does it all? Roughly how much?",
  ] as [string, string, string],
  earlyAccess: "If you'd like early access, say so in your reply.",
  replySubject: "Client portal for developers: my answers",
};

/** A mailto link to the support address with the subject and the three questions filled in. */
export function replyMailto(): string {
  const body = [
    ...pitch.questions.flatMap((q, i) => [`${i + 1}. ${q}`, "", ""]),
    pitch.earlyAccess,
    "",
  ].join("\n");
  return `mailto:${site.email}?subject=${encodeURIComponent(pitch.replySubject)}&body=${encodeURIComponent(body)}`;
}
