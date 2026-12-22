import { day } from "@/lib/format";

export type Stop = { id?: number | string; title: string; done: boolean | number; due_date?: string | null };

/**
 * A project's milestones drawn as a delivery route: done stops are solid, the current stop is the
 * signal-orange marker, the rest are hollow and joined by a dashed line still to travel.
 * `full` adds each stop's name and date underneath; `compact` is the route alone, for cards.
 */
export function ShipmentTrack({ stops, size = "full", dark = false }: { stops: Stop[]; size?: "full" | "compact"; dark?: boolean }) {
  if (stops.length === 0) return null;
  const current = stops.findIndex((s) => !s.done);
  const ink = dark ? "var(--paper)" : "var(--ink)";
  const faded = dark ? "color-mix(in srgb, var(--paper) 65%, transparent)" : "var(--muted)";
  const full = size === "full";

  const segment = (travelled: boolean) => ({
    borderTop: `2px ${travelled ? "solid" : "dashed"} ${travelled ? ink : faded}`,
  });

  return (
    <div className={full ? "scroll-x relative -mx-1 px-1 pb-1" : ""} {...(full && !dark && { tabIndex: 0, role: "group", "aria-label": "Milestone route" })}>
      <ol className="flex" style={full ? { minWidth: `${stops.length * 5.5}rem` } : undefined}>
        {stops.map((s, i) => {
          const state = s.done ? "done" : i === current ? "current" : "upcoming";
          return (
            <li key={s.id ?? i} className="min-w-0 flex-1">
              <div className={`flex items-center ${full ? "h-6" : "h-4"}`} aria-hidden>
                <span className="flex-1" style={i === 0 ? undefined : segment(state !== "upcoming")} />
                {state === "done" && <span className={full ? "size-3.5" : "size-2.5"} style={{ background: ink }} />}
                {state === "current" && (
                  <span className="relative grid place-items-center">
                    <span className={`pulse-dot absolute rotate-45 border-2 border-signal ${full ? "size-6" : "size-4"}`} />
                    <span className={`rotate-45 bg-signal ${full ? "size-4" : "size-3"}`} />
                  </span>
                )}
                {state === "upcoming" && <span className={`border-2 ${full ? "size-3.5" : "size-2.5"}`} style={{ borderColor: faded }} />}
                <span className="flex-1" style={i === stops.length - 1 ? undefined : segment(state === "done")} />
              </div>
              <span className="sr-only">
                {state === "done" ? "Done" : state === "current" ? "In progress" : "Coming up"}: {s.title}
                {s.due_date ? `, due ${day(s.due_date)}` : ""}.
              </span>
              {full && (
                <div className="mt-2 px-1 text-center" aria-hidden>
                  <p
                    className={`truncate text-xs font-semibold ${state === "current" ? "text-signal-text" : ""}`}
                    style={state === "upcoming" ? { color: faded } : undefined}
                    title={s.title}
                  >
                    {s.title}
                  </p>
                  <p className="mt-0.5 font-mono text-[0.65rem]" style={{ color: faded }}>
                    {s.due_date ? day(s.due_date) : " "}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** "Now" and "Next" stop names, for a line under a compact track. */
export function nowAndNext(stops: Stop[]) {
  const i = stops.findIndex((s) => !s.done);
  return { now: i >= 0 ? stops[i] : null, next: i >= 0 ? (stops[i + 1] ?? null) : null, finished: stops.length > 0 && i < 0 };
}
