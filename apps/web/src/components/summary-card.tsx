"use client";

import type { WorkoutDiagnostics, PowerTimeline } from "@wattlap/core";
import { formatTime, formatDecimal } from "@/lib/format";

interface SummaryCardProps {
  timeline: PowerTimeline;
  diagnostics: WorkoutDiagnostics;
}

interface MetricRowProps {
  label: string;
  value: string;
  unit?: string;
}

function MetricRow({ label, value, unit }: MetricRowProps) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-[#8B7355]/20 last:border-0">
      <span className="font-body text-xs uppercase tracking-[0.1em] text-[#C5BCA1]">{label}</span>
      <div className="flex items-baseline gap-1">
        <span className="font-mono text-sm font-medium text-foreground tabular-nums">
          {value}
        </span>
        {unit && (
          <span className="font-mono text-[10px] text-muted-foreground">{unit}</span>
        )}
      </div>
    </div>
  );
}

export function SummaryCard({ timeline, diagnostics }: SummaryCardProps) {
  return (
    <div className="rounded border border-border bg-card p-4 card-glow animate-fade-in-up"
         style={{ animationDelay: "250ms" }}>
      <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1] mb-3">
        Workout Summary
      </h2>

      <div>
        <MetricRow
          label="Duration"
          value={formatTime(timeline.total_duration_s)}
        />
        <MetricRow
          label="Total XSS"
          value={formatDecimal(timeline.actual_xss.total)}
        />
        <MetricRow
          label="Difficulty Score"
          value={formatDecimal(timeline.max_ds)}
        />
        <MetricRow
          label="Avg Power"
          value={String(Math.round(
            timeline.events.reduce((s, e) => s + e.power_profile.reduce((a, b) => a + b, 0), 0) /
            Math.max(1, timeline.events.reduce((s, e) => s + e.power_profile.length, 0))
          ))}
          unit="W"
        />
        <MetricRow
          label="Sectors"
          value={String(diagnostics.sector_reports.length)}
        />
        <MetricRow
          label="Generation"
          value={String(diagnostics.generation_time_ms)}
          unit="ms"
        />
      </div>
    </div>
  );
}
