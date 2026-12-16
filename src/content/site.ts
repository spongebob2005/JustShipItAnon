/**
 * All marketing copy lives here so you can rebrand without touching components.
 * Prices and turnaround times are placeholders: set your own before launch.
 */
export const site = {
  name: "JustShipItAnon",
  email: "justshipitanon-support@googlegroups.com",
  availability: "Booking projects for next month",
  tagline: "You brief it. We build it. We ship it.",
  pitch:
    "A white-label product studio for founders and agencies. Send us the scope, track every build on a live project page, and put your name on the result. Ours never has to appear.",

  ticker: [
    "Fixed-scope sprints",
    "Weekly drops to your portal",
    "You own 100% of the code",
    "NDA by default",
    "White-label friendly",
    "Approve or request changes in one click",
  ],

  services: [
    { code: "01", title: "MVPs & new products", body: "From a scoped brief to a working product your first users can log into. Auth, payments, admin included." },
    { code: "02", title: "Web apps & dashboards", body: "Data-heavy internal tools and customer dashboards that stay fast with thousands of rows." },
    { code: "03", title: "Marketing sites", body: "Landing pages and CMS-backed sites with real performance budgets and clean handover." },
    { code: "04", title: "White-label overflow", body: "Agencies hand us the build, keep the client relationship, and present the work as their own." },
    { code: "05", title: "Rescue & refactor", body: "Inherited a half-finished codebase? We audit it, stabilise it, and get it out the door." },
    { code: "06", title: "Care plans", body: "Monthly maintenance, upgrades and small features after launch, on a predictable retainer." },
  ],

  process: [
    { step: "Brief", body: "Fill in the project form. We reply within one business day with questions or a call slot." },
    { step: "Quote", body: "A fixed scope, a fixed price and a milestone plan. No hourly surprises." },
    { step: "Build", body: "Work ships to your private portal every week. You see progress, not status meetings." },
    { step: "Review", body: "Approve each deliverable or request changes with a note. Every version is kept." },
    { step: "Ship", body: "We deploy, hand over the repo and credentials, and stay on call for two weeks." },
  ],

  plans: [
    {
      name: "Sprint",
      price: "$1,500",
      unit: "per 2-week sprint",
      blurb: "A focused chunk of work on an existing product.",
      features: ["One clear goal per sprint", "Weekly drop + demo", "Portal tracking", "Code in your repo"],
      featured: false,
    },
    {
      name: "Launch",
      price: "from $3,500",
      unit: "fixed scope",
      blurb: "A new product or site, from brief to production.",
      features: ["Scope & milestone plan", "Design + build + deploy", "Unlimited review rounds per milestone", "2 weeks post-launch support"],
      featured: true,
    },
    {
      name: "Care",
      price: "$450",
      unit: "per month",
      blurb: "Keep a shipped product healthy and moving.",
      features: ["Dependency & security upgrades", "Up to 8h of small features", "Uptime monitoring", "Priority response"],
      featured: false,
    },
  ],

  faq: [
    { q: "What does the \"Anon\" mean?", a: "We work white-label. Our name stays off your product, your repo and your client's invoice unless you want it there." },
    { q: "Who owns the code?", a: "You do, from the first commit. We work in your repository, or transfer ours to you at handover." },
    { q: "How do I see progress?", a: "Every project gets a private tracking page in the client portal: milestones, every shipped deliverable, invoices and a message thread." },
    { q: "What if I don't like a deliverable?", a: "Hit \"Request changes\" with a note. We ship a new version on the same page so you can compare." },
    { q: "How do payments work?", a: "Usually 50% to start and 50% at launch. Invoices appear in your portal, where you can pay online or print a copy." },
  ],

  projectTypes: ["MVP / new product", "Web app / dashboard", "Marketing site", "White-label for my agency", "Rescue an existing codebase", "Something else"],
  budgets: ["Under $2k", "$2k – $5k", "$5k – $10k", "$10k – $20k", "$20k+", "Not sure yet"],
  timelines: ["ASAP", "Within a month", "1–2 months", "3+ months", "Flexible"],
};
