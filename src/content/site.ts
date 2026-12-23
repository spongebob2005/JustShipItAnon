/**
 * The public site's copy (home page, footer), in one place. The home page is for freelance
 * developers: clients join from a developer's page or an invite.
 * Say only what works today; anything not built yet stays off this page.
 */
export const site = {
  name: "JustShipItAnon",
  email: "justshipitanon-support@googlegroups.com",
  badge: "Free while we're getting started",
  /** Three short sentences: the hero shows one per line, the last in orange. */
  tagline: "Ship the build. Get the approval. Get paid.",
  pitch:
    "A client portal for freelance developers. Bring in your clients, ship every build to their project page, and let them approve it and pay your invoice, all in one place.",
  clientsNote: "Here as a client? Join from your developer's page or their invite, then sign in to follow your projects.",

  ticker: [
    "Free while we're getting started",
    "Clients pay you directly",
    "Every version kept: v1, v2, v3…",
    "Approve or request changes in one click",
    "Your invoices, your payment link",
    "No cut of your project money",
  ],

  features: [
    { code: "01", title: "Bring in your clients", body: "Invite a client by email, or share your own page: people send you a project request, and you accept or decline." },
    { code: "02", title: "Milestones as a route", body: "Plan each project in milestones. Your client sees where it stands without having to ask." },
    { code: "03", title: "Every version kept", body: "Ship a preview link with notes. Each new version sits next to the last, so v2 is easy to compare with v1." },
    { code: "04", title: "Reviews in one click", body: "Your client approves a deliverable or requests changes with a note. You get an email either way." },
    { code: "05", title: "Invoices from you", body: "Send invoices from the project with your name, tax ID and your own payment link or bank details." },
    { code: "06", title: "Messages on the project", body: "Talk about the work next to the work, instead of in an email thread nobody can find later." },
  ],

  steps: [
    { step: "Invite", body: "Add your client, or accept a request from your page. They make a free account in a minute." },
    { step: "Plan", body: "Open a project with milestones, dates and a budget. It becomes the route your client follows." },
    { step: "Ship", body: "Post a preview link with notes. Shipping the same deliverable again makes a new version." },
    { step: "Review", body: "Your client approves it or asks for changes with a note, from their project page." },
    { step: "Get paid", body: "Send the invoice. Your client pays you through your own link, and you mark it paid." },
  ],

  money: {
    title: "Your money goes straight to you.",
    points: [
      { title: "Your payment link", body: "PayPal, Razorpay, Stripe, a UPI page or bank details: invoices show whatever you already use." },
      { title: "No cut, no middleman", body: "JustShipItAnon never holds, processes or takes a share of what your clients pay you." },
      { title: "Free for now", body: "No card, no trial clock. When Pro opens, join before it and you keep unlimited projects for free." },
    ],
  },

  /** The home page's pricing. `soonNote` replaces `note` until Pro can be bought (config.ts plansEnabled). */
  plans: {
    title: "Start free. Go Pro when it's busy.",
    free: {
      name: "Free",
      features: ["2 active projects at once", "Unlimited clients, always free for them", "Milestones, versions, reviews and messages", "Invoices with your own payment link"],
    },
    pro: {
      name: "Pro",
      features: [
        "Unlimited active projects",
        "Automatic reminders for unpaid invoices",
        "Project templates",
        "Your own colour on invoices, without our name",
        "All your invoices as a CSV",
      ],
    },
    note: "Shipped and on-hold projects don't count. Cancel Pro any time and nothing is deleted.",
    soonNote: "Pro isn't on sale yet, and the Free limit doesn't apply until it is. Sign up before then and you keep unlimited projects for free.",
  },

  /** Replaces the "free for now" lines once paid plans are on. */
  withPlans: {
    badge: "Free for up to 2 active projects",
    ticker: "Free plan, no card needed",
    moneyPoint: { title: "Free to start", body: "The Free plan needs no card and has no trial clock. Pro is a flat monthly price, however much your clients pay you." },
    cost: "Free covers 2 active projects at once, with no card. Pro is a monthly plan with unlimited projects, invoice reminders and more. Clients never pay to use it.",
  },

  faq: [
    {
      q: "What does it cost?",
      a: "Nothing right now. A paid plan, Pro, is opening soon; the price is under Pricing. We'll email you first, and developers who join before then keep unlimited projects for free. Clients never pay to use it.",
    },
    {
      q: "Who handles the money?",
      a: "You and your client. Your invoices link to your own way of getting paid, and the money goes straight to you. JustShipItAnon never touches it.",
    },
    {
      q: "Do my clients need an account?",
      a: "Yes, a free one. They make it from your page or your invite, with a password or Google, and see only the projects they're on.",
    },
    {
      q: "Can new clients find their way to me?",
      a: "You get your own page to share, with your skills, past work and starting price. Anyone with the link can send you a project request. Accept it and it becomes a project, with them as your client.",
    },
    {
      q: "Can a client work with more than one developer?",
      a: "Yes. One client account can follow projects with several developers, and each developer sees only their own.",
    },
    {
      q: "Who can see my projects?",
      a: "You and the client on each project. Other developers and other clients can't see them.",
    },
    {
      q: "I'm a client. How do I join?",
      a: "From your developer's page or an invite. On their page, choose Request a project; if you've already agreed on the work, ask them to invite you by email instead.",
    },
  ],
};
