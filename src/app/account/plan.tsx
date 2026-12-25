import Link from "next/link";
import { openBillingPortal, startProCheckout, updateProSettings } from "@/app/actions/plans";
import { StatefulForm, Submit } from "@/components/forms";
import { Section } from "@/components/ui";
import { site } from "@/content/site";
import { get } from "@/lib/db";
import { day } from "@/lib/format";
import { mayHaveOffer, OFFER, offerFor } from "@/lib/offer";
import { FREE_ACTIVE_PROJECTS, type Plan, PRO_PRICE } from "@/lib/plans";
import { subscriptionOf } from "@/lib/subscriptions";

/** Account → Plan. `returned` is set when the developer has just come back from Dodo's checkout. */
export async function PlanSection({ userId, plan, returned }: { userId: number; plan: Plan; returned: boolean }) {
  const sub = await subscriptionOf(userId);
  const settings = plan.pro
    ? await get<{ accent_color: string | null; invoice_reminders: number }>("SELECT accent_color, invoice_reminders FROM users WHERE id = ?", userId)
    : undefined;
  const offer = plan.pro ? null : await offerFor(userId);
  const ends = sub?.period_ends_at ? day(sub.period_ends_at) : null;

  return (
    <div id="plan" className="scroll-mt-6 lg:col-span-2">
      <Section title="Plan" aside={<span className="font-mono text-xs font-bold">{plan.pro ? "PRO" : "FREE"}</span>}>
        {returned && (
          <p role="status" className={`mb-4 border-2 px-3 py-2 text-sm font-semibold ${plan.pro ? "border-good text-good" : "border-warn text-warn"}`}>
            {plan.pro ? "You're on Pro. Thank you!" : "Your payment isn't confirmed yet. If you finished paying, reload this page in a minute."}
          </p>
        )}
        <div className="grid gap-8 grid-cols-1 lg:grid-cols-2">
          <div className="space-y-3 text-sm">
            {plan.pro ? (
              <>
                <p className="text-lg font-bold">Pro, {PRO_PRICE} a month</p>
                {sub && mayHaveOffer(sub.created_at) && (
                  <p className="text-ink-2">
                    If you joined with the {OFFER.name}, your first {OFFER.months} payments are {OFFER.price}. Your receipts show each one.
                  </p>
                )}
                {sub?.status === "past_due" && (
                  <p role="alert" className="font-semibold text-bad">Your last payment failed. Update your card to keep Pro.</p>
                )}
                {ends && <p className="text-ink-2">{sub?.cancel_at_period_end ? `Cancelled. Pro stays on until ${ends}.` : `Renews ${ends}.`}</p>}
              </>
            ) : (
              <>
                <p className="text-lg font-bold">Free</p>
                <p className="text-ink-2">
                  {plan.early
                    ? "You joined before paid plans, so you keep unlimited projects for free."
                    : `${plan.active} of ${FREE_ACTIVE_PROJECTS} active projects used. Shipped and on-hold projects don't count.`}
                </p>
                {offer ? (
                  <div className="border-2 border-ink px-3 py-2">
                    <p className="label !text-ink">{offer.name}</p>
                    <p className="mt-1 font-semibold">
                      Pro is {offer.price} a month for your first {offer.months} months, then {PRO_PRICE} a month.
                    </p>
                    <p className="text-ink-2">Ends {offer.lastDay}. The discount is applied for you at checkout.</p>
                  </div>
                ) : null}
                <p className="font-semibold">{offer ? "Pro adds:" : `Pro is ${PRO_PRICE} a month and adds:`}</p>
                <ul className="list-disc space-y-1 pl-5 text-ink-2">
                  {site.plans.pro.features.filter((f) => !plan.early || f !== site.plans.pro.features[0]).map((f) => <li key={f}>{f}</li>)}
                </ul>
                <StatefulForm action={startProCheckout} submit={<Submit pendingText="Opening checkout…">Upgrade to Pro</Submit>}>
                  <p className="text-xs text-muted">Paid through Dodo Payments. Tax may be added. Cancel any time; nothing is deleted if you do.</p>
                </StatefulForm>
              </>
            )}
            {sub && (
              <StatefulForm action={openBillingPortal} submit={<Submit className="btn btn-sm" pendingText="Opening…">Card, receipts and cancelling</Submit>} />
            )}
          </div>
          {settings && (
            <StatefulForm action={updateProSettings} className="grid content-start gap-4" submit={<Submit className="btn btn-sm btn-signal">Save Pro settings</Submit>}>
              <label className="flex items-start gap-3 text-sm">
                <input name="reminders" type="checkbox" defaultChecked={Boolean(settings.invoice_reminders)} className="mt-1 size-4 shrink-0 accent-[var(--signal)]" />
                <span>
                  <span className="font-semibold">Remind clients about unpaid invoices</span>
                  <span className="block text-muted">An email on the due date, then 3, 7 and 14 days after, until you mark it paid. Invoices without a due date get none.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 text-sm">
                <input name="use_accent" type="checkbox" defaultChecked={Boolean(settings.accent_color)} className="mt-1 size-4 shrink-0 accent-[var(--signal)]" />
                <span className="font-semibold">Use my own colour on invoices</span>
              </label>
              <label className="field">
                <span className="label">Invoice colour</span>
                <input name="accent_color" type="color" defaultValue={settings.accent_color ?? "#ff4f00"} className="h-10 w-20 cursor-pointer border-2 border-ink bg-card p-1" />
              </label>
              <p className="text-xs text-muted">
                Pro also gives you <Link href="/studio/projects/new" className="underline">project templates</Link> and a{" "}
                <Link href="/studio/invoices" className="underline">CSV of your invoices</Link>.
              </p>
            </StatefulForm>
          )}
        </div>
      </Section>
    </div>
  );
}
