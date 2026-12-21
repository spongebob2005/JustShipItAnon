/** Which side of the app a page or action belongs to: a developer's own work, or the client portal. */
export type Area = "studio" | "portal";

export type User = {
  id: number;
  email: string;
  name: string;
  company: string | null;
  created_at: number;
  /** 1 when the account has the developer side turned on. Any account can also be someone's client. */
  is_developer: number;
  /** 1 once the email address is confirmed. */
  email_verified: number;
  /** 1 while the user is on a generated password they must replace. */
  must_change_password?: number;
  /** Google account email, once they've signed in with Google. */
  google_email?: string | null;
  /** 0 for accounts that only sign in with Google (no password set yet). */
  has_password?: number;
  /** 1 when sign-in also needs an authenticator-app code. */
  two_step?: number;
};

export const PROJECT_STATUSES = ["intake", "building", "review", "shipped", "paused"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export type Project = {
  id: number;
  name: string;
  summary: string | null;
  client_id: number;
  developer_id: number;
  status: ProjectStatus;
  budget_cents: number;
  start_date: string | null;
  due_date: string | null;
  created_at: number;
  updated_at: number;
};

export type ProjectRow = Project & {
  developer_name: string;
  client_name: string;
  client_company: string | null;
  client_email: string;
  milestones_total: number;
  milestones_done: number;
  awaiting_review: number;
};

export type Milestone = {
  id: number;
  project_id: number;
  title: string;
  due_date: string | null;
  done: number;
  position: number;
};

export type DeliverableStatus = "in_review" | "approved" | "changes_requested";
export type Deliverable = {
  id: number;
  project_id: number;
  title: string;
  notes: string | null;
  url: string | null;
  version: number;
  status: DeliverableStatus;
  review_note: string | null;
  reviewed_at: number | null;
  created_at: number;
};

export type Message = {
  id: number;
  project_id: number;
  user_id: number;
  body: string;
  created_at: number;
  author_name: string;
  /** 1 when the author is the project's developer. */
  author_is_developer: number;
};

export const INVOICE_STATUSES = ["draft", "sent", "paid"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export type Invoice = {
  id: number;
  project_id: number;
  title: string;
  amount_cents: number;
  status: InvoiceStatus;
  due_date: string | null;
  paid_at: number | null;
  created_at: number;
  /** Latest Dodo Payments checkout session opened for this invoice. */
  checkout_session_id: string | null;
  /** That session's checkout page and when it was opened, so a second "Pay" click reuses it. */
  checkout_url: string | null;
  checkout_created_at: number | null;
  /** Dodo payment id once paid online. */
  payment_id: string | null;
  /** "online" when paid through Dodo Payments, "manual" when the developer marked it paid. */
  paid_via: "online" | "manual" | null;
};

export type Activity = {
  id: number;
  project_id: number;
  message: string;
  created_at: number;
  actor_name: string | null;
};

export const LEAD_STATUSES = ["new", "contacted", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type Lead = {
  id: number;
  name: string;
  email: string;
  company: string | null;
  project_type: string | null;
  budget: string | null;
  timeline: string | null;
  details: string;
  status: LeadStatus;
  converted_user_id: number | null;
  created_at: number;
};

/** `fields` echoes submitted values back so React's post-action form reset doesn't wipe what the user typed. */
export type FormState =
  | {
      ok?: boolean;
      error?: string;
      message?: string;
      secret?: string;
      fields?: Record<string, string>;
      /** Sign-in passed the password step and now needs an authenticator-app code. */
      step?: "code";
    }
  | undefined;

export type EmailLog = {
  id: number;
  to_email: string;
  subject: string;
  body_text: string;
  body_html: string;
  status: "sent" | "logged" | "failed";
  error: string | null;
  created_at: number;
};
