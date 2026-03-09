/**
 * CSV Export — Second-by-second workout data
 *
 * Columns: time_s, power_w, mpa_w, event_type, sector_id
 */
import type { PowerTimeline, WorkoutDiagnostics, FitnessSignature } from "@wattlap/core";
import { simulateSecond } from "@wattlap/core";

/**
 * Generate a CSV string from a PowerTimeline.
 */
export function generateCSV(
  timeline: PowerTimeline,
  diagnostics: WorkoutDiagnostics,
  athlete: FitnessSignature,
): string {
  // Build sector time ranges
  const sectorRanges: Array<{ start: number; end: number; id: string }> = [];
  let start = 0;
  for (const report of diagnostics.sector_reports) {
    const end = start + report.duration_actual_s;
    sectorRanges.push({ start, end, id: report.sector_id });
    start = end;
  }

  // Flatten power profiles
  const rows: Array<{ time_s: number; power: number; eventType: string }> = [];
  for (const event of timeline.events) {
    for (let i = 0; i < event.power_profile.length; i++) {
      rows.push({
        time_s: event.start_time_s + i,
        power: event.power_profile[i]!,
        eventType: event.event_type,
      });
    }
  }
  rows.sort((a, b) => a.time_s - b.time_s);

  // Replay MPA
  let mpa = athlete.PP;
  let wpBalance = athlete.HIE;

  const lines = ["time_s,power_w,mpa_w,event_type,sector_id"];
  for (const row of rows) {
    const result = simulateSecond(row.power, mpa, wpBalance, athlete);
    mpa = result.mpa;
    wpBalance = result.wp_balance;

    const sector = sectorRanges.find(
      (s) => row.time_s >= s.start && row.time_s < s.end,
    );

    lines.push(
      `${row.time_s},${row.power},${Math.round(mpa)},${row.eventType},${sector?.id ?? ""}`,
    );
  }

  return lines.join("\n");
}

/**
 * Trigger a browser download of a .csv file.
 */
export function downloadCSV(
  timeline: PowerTimeline,
  diagnostics: WorkoutDiagnostics,
  athlete: FitnessSignature,
  filename: string = "wattlap-workout.csv",
): void {
  const csv = generateCSV(timeline, diagnostics, athlete);
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
