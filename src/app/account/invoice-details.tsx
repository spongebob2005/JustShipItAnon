"use client";

import { useActionState } from "react";
import { updateInvoiceDetails } from "@/app/actions/invoice-details";
import { FormNote, Submit } from "@/components/forms";

export type SavedDetails = {
  business_name: string | null;
  contact_email: string | null;
  invoice_address: string | null;
  tax_id: string | null;
  payment_link: string | null;
  payment_note: string | null;
};

/** Account → Invoice details. After an error the form keeps what was typed; after a save it shows the saved values. */
export function InvoiceDetailsForm({ saved, name }: { saved: SavedDetails; name: string }) {
  const [state, action] = useActionState(updateInvoiceDetails, undefined);
  const v = (k: keyof SavedDetails) => (state?.error ? state.fields?.[k] : undefined) ?? saved[k] ?? "";

  return (
    <form key={state?.error ? JSON.stringify(state.fields) : JSON.stringify(saved)} action={action} className="grid gap-3">
      <p className="text-sm text-ink-2">
        Your clients see these on every invoice you send. Leave a field empty to leave it off.
      </p>
      <label className="field">
        <span className="label">Name or business name</span>
        <input name="business_name" defaultValue={v("business_name")} maxLength={160} placeholder={name} className="input" />
      </label>
      <label className="field">
        <span className="label">Contact email</span>
        <input name="contact_email" type="email" defaultValue={v("contact_email")} maxLength={200} autoComplete="email" className="input" />
        <span className="text-xs text-muted">Shown on invoices, and clients&apos; replies to project emails go here. Empty: no email is shown.</span>
      </label>
      <label className="field">
        <span className="label">Address</span>
        <textarea name="invoice_address" defaultValue={v("invoice_address")} maxLength={500} rows={3} className="input" />
      </label>
      <label className="field">
        <span className="label">Tax ID</span>
        <input name="tax_id" defaultValue={v("tax_id")} maxLength={60} placeholder="GSTIN, VAT number…" className="input" />
      </label>
      <label className="field">
        <span className="label">Payment link</span>
        <input name="payment_link" type="url" defaultValue={v("payment_link")} maxLength={500} placeholder="https://paypal.me/yourname" className="input" />
        <span className="text-xs text-muted">Any https link where clients can pay you: PayPal, Razorpay, Stripe, a UPI page…</span>
      </label>
      <label className="field">
        <span className="label">Payment instructions</span>
        <textarea name="payment_note" defaultValue={v("payment_note")} maxLength={1000} rows={4} placeholder="Bank transfer: account name, number, IFSC…" className="input" />
      </label>
      <FormNote state={state} />
      <div>
        <Submit>Save invoice details</Submit>
      </div>
    </form>
  );
}
