"use client";

import type { RaceStoryRow, RaceStoryEvent } from "@/lib/chart-transforms";
import { formatTime } from "@/lib/format";

interface RaceStoryProps {
  data: RaceStoryRow[];
}

/** Icon prefix for event type */
function EventIcon({ type }: { type: RaceStoryEvent["type"] }) {
  if (type === "climb") return <span className="text-[10px]">&#9650;</span>;
  if (type === "cobbles") return <span className="text-[10px]">&#9632;</span>;
  if (type === "gravel") return <span className="text-[10px]">&#8776;</span>;
  return <span className="text-[10px]">&#9654;</span>;
}

/** MPA Battery indicator */
function MPABattery({ pct }: { pct: number }) {
  let colorClass = "mpa-battery-high";
  if (pct < 15) colorClass = "mpa-battery-critical";
  else if (pct < 30) colorClass = "mpa-battery-low";
  else if (pct < 70) colorClass = "mpa-battery-mid";

  return (
    <div className="flex items-center gap-1.5">
      <div className="mpa-battery">
        <div
          className={`mpa-battery-fill ${colorClass}`}
          style={{ width: `${Math.max(2, pct)}%` }}
        />
      </div>
      <span className="font-mono text-[10px] tabular-nums text-[#8B7355]">
        {pct}%
      </span>
    </div>
  );
}

/** Single event tag pill */
function EventTag({ event }: { event: RaceStoryEvent }) {
  const isCourseFeature = event.type === "climb" || event.type === "cobbles";

  if (isCourseFeature) {
    return (
      <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-body font-medium bg-[#C5BCA1]/15 text-[#C5BCA1] border border-[#C5BCA1]/20">
        <EventIcon type={event.type} />
        {event.name}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-body text-[#8B7355]">
      <EventIcon type={event.type} />
      {event.name}
    </span>
  );
}

export function SectorTable({ data }: RaceStoryProps) {
  return (
    <div
      className="rounded border border-border bg-card card-glow animate-fade-in-up overflow-hidden"
      style={{ animationDelay: "150ms" }}
    >
      <div className="px-4 pt-4 pb-2">
        <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1]">
          Race Story
        </h2>
      </div>

      <div className="px-4 pb-4 space-y-2">
        {data.map((row) => (
          <div
            key={row.index}
            className="rounded bg-[#352D27]/60 border border-[#8B7355]/20 p-3 transition-colors duration-150 hover:bg-[#352D27]/80"
            style={{ borderLeftWidth: "4px", borderLeftColor: row.zoneColor }}
          >
            {/* Top row: sector number + name | duration */}
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-[10px] text-[#8B7355] tabular-nums">
                  S{row.index}
                </span>
                <span className="font-heading text-sm font-bold uppercase tracking-wider text-foreground">
                  {row.name}
                </span>
              </div>
              <span className="font-mono text-sm font-medium text-foreground tabular-nums">
                {formatTime(row.duration_s)}
              </span>
            </div>

            {/* Event tags row */}
            {row.events.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {row.events.map((event, j) => (
                  <EventTag key={`${event.name}-${j}`} event={event} />
                ))}
              </div>
            )}

            {/* Bottom row: zone pill | MPA battery */}
            <div className="flex items-center justify-between">
              <div
                className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-heading text-[10px] font-bold uppercase tracking-wider"
                style={{
                  color: row.zoneColor,
                  backgroundColor: row.zoneColor + "20",
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: row.zoneColor }}
                />
                {row.zoneName}
              </div>
              <MPABattery pct={row.mpaBatteryPct} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
