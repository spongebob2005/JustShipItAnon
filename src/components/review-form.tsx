"use client";

import { useState } from "react";
import { reviewDeliverable } from "@/app/actions/projects";
import { Submit } from "./forms";

export function ReviewForm({ id, asAdmin = false }: { id: number; asAdmin?: boolean }) {
  const [mode, setMode] = useState<"idle" | "changes">("idle");

  if (mode === "changes") {
    return (
      <form action={reviewDeliverable} className="mt-3 grid gap-2">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="decision" value="changes_requested" />
        <textarea name="note" required maxLength={4000} autoFocus rows={3} className="input text-sm" placeholder="What should change? Be specific; this goes straight to the team." />
        <div className="flex gap-2">
          <Submit className="btn btn-sm btn-ink" pendingText="Sending…">Send change request</Submit>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setMode("idle")}>Cancel</button>
        </div>
      </form>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <form action={reviewDeliverable}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="decision" value="approved" />
        <Submit className="btn btn-sm btn-signal" pendingText="Approving…">{asAdmin ? "Mark approved" : "Approve ✓"}</Submit>
      </form>
      <button type="button" className="btn btn-sm" onClick={() => setMode("changes")}>Request changes</button>
    </div>
  );
}
