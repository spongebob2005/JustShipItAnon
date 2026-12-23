"use client";

import { useActionState } from "react";
import { saveProfile } from "@/app/actions/profile";
import { FormNote, Submit } from "@/components/forms";
import type { Profile } from "@/lib/profiles";

/** Studio → Profile. After an error the form keeps what was typed; after a save it shows the saved values. */
export function ProfileForm({ saved, base, currency, maxLinks }: { saved: Profile | null; base: string; currency: string; maxLinks: number }) {
  const [state, action] = useActionState(saveProfile, undefined);
  const typed = state?.error ? state.fields : undefined;
  const v = (k: string, now: string | null | undefined) => typed?.[k] ?? now ?? "";
  const box = (k: "taking" | "public", now: boolean) => (typed ? typed[k] === "on" : now);
  const boxStyle = "mt-1 size-4 shrink-0 accent-[var(--signal)]";

  return (
    <form key={JSON.stringify(typed ?? saved)} action={action} className="grid gap-4">
      <label className="flex items-start gap-3 text-sm">
        <input name="public" type="checkbox" defaultChecked={box("public", saved?.public ?? false)} className={boxStyle} />
        <span>
          <span className="font-semibold">Make my profile public</span>
          <span className="block text-muted">Anyone with the link can see this page, and it will appear in the developer list when that opens.</span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input name="taking" type="checkbox" defaultChecked={box("taking", saved?.taking ?? true)} className={boxStyle} />
        <span>
          <span className="font-semibold">Taking new projects</span>
          <span className="block text-muted">Untick to keep the page up without the request button.</span>
        </span>
      </label>
      <label className="field">
        <span className="label">Handle</span>
        <input name="handle" defaultValue={v("handle", saved?.handle)} maxLength={30} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="your-name" className="input" />
        <span className="text-xs text-muted [overflow-wrap:anywhere]">Your page is {base}/d/your-name. If you change it later, the old link forwards to the new one.</span>
      </label>
      <label className="field">
        <span className="label">Headline</span>
        <input name="headline" defaultValue={v("headline", saved?.headline)} maxLength={100} placeholder="Web apps in Next.js, from idea to launch" className="input" />
      </label>
      <label className="field">
        <span className="label">About</span>
        <textarea name="about" defaultValue={v("about", saved?.about)} maxLength={1500} rows={7} placeholder="What you build, who for, and how you like to work." className="input" />
      </label>
      <label className="field">
        <span className="label">Skills</span>
        <input name="skills" defaultValue={v("skills", saved?.skills.join(", "))} maxLength={300} placeholder="Next.js, Postgres, Stripe" className="input" />
        <span className="text-xs text-muted">Up to 8, separated by commas.</span>
      </label>
      <label className="field">
        <span className="label">Projects from ({currency})</span>
        <input name="from_price" inputMode="numeric" defaultValue={v("from_price", saved?.from_cents ? String(saved.from_cents / 100) : "")} maxLength={7} placeholder="800" className="input" />
        <span className="text-xs text-muted">Your usual starting price. Leave empty to leave it off.</span>
      </label>
      <fieldset className="grid gap-3">
        <legend className="label mb-2">Past work</legend>
        {Array.from({ length: maxLinks }, (_, i) => (
          <div key={i} className="grid gap-2 grid-cols-1 sm:grid-cols-[1fr_2fr]">
            <input name={`link_title_${i}`} aria-label={`Link ${i + 1} title`} defaultValue={v(`link_title_${i}`, saved?.links[i]?.title)} maxLength={80} placeholder="Title" className="input" />
            <input name={`link_url_${i}`} type="url" aria-label={`Link ${i + 1} address`} defaultValue={v(`link_url_${i}`, saved?.links[i]?.url)} maxLength={500} placeholder="https://" className="input" />
          </div>
        ))}
      </fieldset>
      <FormNote state={state} />
      <div>
        <Submit pendingText="Saving…">Save profile</Submit>
      </div>
    </form>
  );
}
