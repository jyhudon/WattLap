/**
 * Transform PowerTimeline output into Recharts-compatible data arrays.
 *
 * Handles:
 * - Flattening second-by-second power from events into a continuous array
 * - Computing MPA by replaying the physics engine
 * - Bucketing for performance (5-second averages for long workouts)
 * - Zone classification per data point
 * - Sector boundary markers
 * - Race Story data (events, course features, MPA battery)
 */
import type {
  PowerTimeline,
  WorkoutDiagnostics,
  FitnessSignature,
  CourseSkeleton,
  TimelineEvent,
} from "@wattlap/core";
import { simulateSecond } from "@wattlap/core";
import { getZone, CHART_BUCKET_SECONDS } from "./constants";

// ─── Chart Data Types ───────────────────────────────────────────────────────

export interface ChartDataPoint {
  time_s: number;
  power: number;
  mpa: number;
  zone: number;
  zoneColor: string;
  zoneName: string;
  sectorName: string;
  sectorIdx: number;
  eventType: string;
}

export interface SectorBoundary {
  startTime: number;
  endTime: number;
  name: string;
  index: number;
}

export interface TransformedChartData {
  dataPoints: ChartDataPoint[];
  sectorBoundaries: SectorBoundary[];
  maxPower: number;
  maxTime: number;
}

// ─── Sector Mapping ─────────────────────────────────────────────────────────
// Sector names are derived dynamically from the skeleton.

/** Build sector name lookup from skeleton */
function buildSectorNames(skeleton?: CourseSkeleton): Record<string, string> {
  if (!skeleton) return {};
  const map: Record<string, string> = {};
  for (const sector of skeleton.sectors) {
    map[String(sector.sector_id)] = sector.sector_name;
  }
  return map;
}

/** Internal event types to exclude from Race Story display */
const HIDDEN_RACE_EVENT_TYPES = new Set([
  "recovery",
  "climb",
  "cobbles",
  "gravel",
  "technical",
  "tempo",
  "inter-sector-transition",
]);

/** Prettify a terrain_event_id (underscore slug → Title Case) */
function prettifyEventName(slug: string): string {
  return slug
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/(\d)(St|Nd|Rd|Th)\b/gi, "$1$2"); // fix ordinals
}

// ─── Main Transform ─────────────────────────────────────────────────────────

/**
 * Transform a PowerTimeline + Diagnostics into Recharts-ready data.
 */
export function transformTimelineToChartData(
  timeline: PowerTimeline,
  diagnostics: WorkoutDiagnostics,
  athlete: FitnessSignature,
  skeleton?: CourseSkeleton,
): TransformedChartData {
  const sectorNames = buildSectorNames(skeleton);
  // Step 1: Flatten all events into a continuous second-by-second power array
  // with sector/event metadata
  const rawPoints: Array<{
    time_s: number;
    power: number;
    sectorName: string;
    sectorIdx: number;
    eventType: string;
  }> = [];

  // Build sector time ranges from diagnostics
  const sectorBoundaries: SectorBoundary[] = [];
  let sectorStartTime = 0;

  for (let i = 0; i < diagnostics.sector_reports.length; i++) {
    const report = diagnostics.sector_reports[i]!;
    const endTime = sectorStartTime + report.duration_actual_s;
    const name = sectorNames[report.sector_id] ?? `Sector ${report.sector_id}`;
    sectorBoundaries.push({
      startTime: sectorStartTime,
      endTime,
      name,
      index: i,
    });
    sectorStartTime = endTime;
  }

  // Flatten power profiles from timeline events
  for (const event of timeline.events) {
    // Find which sector this event belongs to
    const eventMidTime = (event.start_time_s + event.end_time_s) / 2;
    const sector = sectorBoundaries.find(
      (s) => eventMidTime >= s.startTime && eventMidTime < s.endTime,
    ) ?? sectorBoundaries[sectorBoundaries.length - 1];

    for (let i = 0; i < event.power_profile.length; i++) {
      rawPoints.push({
        time_s: event.start_time_s + i,
        power: event.power_profile[i]!,
        sectorName: sector?.name ?? "Unknown",
        sectorIdx: sector?.index ?? 0,
        eventType: event.event_type,
      });
    }
  }

  // Sort by time
  rawPoints.sort((a, b) => a.time_s - b.time_s);

  // Step 2: Compute MPA by replaying physics engine
  let currentMPA = athlete.PP;
  let wpBalance = athlete.HIE;
  const pointsWithMPA = rawPoints.map((p) => {
    const result = simulateSecond(p.power, currentMPA, wpBalance, athlete);
    currentMPA = result.mpa;
    wpBalance = result.wp_balance;
    return { ...p, mpa: currentMPA };
  });

  // Step 3: Bucket into N-second averages for performance
  const bucketSize = rawPoints.length > 3600 ? CHART_BUCKET_SECONDS : 1;
  const dataPoints: ChartDataPoint[] = [];

  for (let i = 0; i < pointsWithMPA.length; i += bucketSize) {
    const bucket = pointsWithMPA.slice(i, i + bucketSize);
    const avgPower = bucket.reduce((sum, p) => sum + p.power, 0) / bucket.length;
    const avgMPA = bucket.reduce((sum, p) => sum + p.mpa, 0) / bucket.length;
    const midPoint = bucket[Math.floor(bucket.length / 2)]!;
    const zone = getZone(avgPower, athlete.CP);

    dataPoints.push({
      time_s: midPoint.time_s,
      power: Math.round(avgPower),
      mpa: Math.round(avgMPA),
      zone: zone.zone,
      zoneColor: zone.color,
      zoneName: zone.name,
      sectorName: midPoint.sectorName,
      sectorIdx: midPoint.sectorIdx,
      eventType: midPoint.eventType,
    });
  }

  const maxPower = Math.max(...dataPoints.map((d) => Math.max(d.power, d.mpa)), athlete.PP);
  const maxTime = rawPoints.length > 0 ? rawPoints[rawPoints.length - 1]!.time_s : 0;

  return {
    dataPoints,
    sectorBoundaries,
    maxPower,
    maxTime,
  };
}

// ─── Sector Table Data (Legacy) ─────────────────────────────────────────────

export interface SectorTableRow {
  index: number;
  name: string;
  duration_s: number;
  avgPower: number;
  peakPower: number;
  xss: number;
  grade: string;
}

/**
 * Extract sector table data from diagnostics + timeline.
 */
export function extractSectorTableData(
  timeline: PowerTimeline,
  diagnostics: WorkoutDiagnostics,
  skeleton?: CourseSkeleton,
): SectorTableRow[] {
  const sectorNames = buildSectorNames(skeleton);
  const rows: SectorTableRow[] = [];
  let sectorStart = 0;

  for (let i = 0; i < diagnostics.sector_reports.length; i++) {
    const report = diagnostics.sector_reports[i]!;
    const sectorEnd = sectorStart + report.duration_actual_s;
    const name = sectorNames[report.sector_id] ?? `Sector ${report.sector_id}`;

    // Find events that belong to this sector
    const sectorEvents = timeline.events.filter((e) => {
      const mid = (e.start_time_s + e.end_time_s) / 2;
      return mid >= sectorStart && mid < sectorEnd;
    });

    // Compute avg and peak power from power profiles
    const allPowers: number[] = [];
    for (const event of sectorEvents) {
      allPowers.push(...event.power_profile);
    }

    const avgPower = allPowers.length > 0
      ? allPowers.reduce((s, p) => s + p, 0) / allPowers.length
      : 0;
    const peakPower = allPowers.length > 0 ? Math.max(...allPowers) : 0;

    rows.push({
      index: i + 1,
      name,
      duration_s: report.duration_actual_s,
      avgPower: Math.round(avgPower),
      peakPower: Math.round(peakPower),
      xss: report.xss_actual.total,
      grade: report.grade,
    });

    sectorStart = sectorEnd;
  }

  return rows;
}

// ─── Race Story Data ────────────────────────────────────────────────────────

/** A tagged event (race tactic or course feature) inside a sector */
export interface RaceStoryEvent {
  name: string;
  /** "race" = optimizer-placed tactical event, "climb" / "cobbles" / "gravel" = course feature */
  type: "race" | "climb" | "cobbles" | "gravel";
}

/** One sector row for the Race Story table */
export interface RaceStoryRow {
  index: number;
  name: string;
  duration_s: number;
  avgPower: number;
  /** Dominant zone info for the sector */
  zoneName: string;
  zoneColor: string;
  zoneNumber: number;
  /** All tagged events in this sector (race events + course features) */
  events: RaceStoryEvent[];
  /** MPA battery: percentage of HIE remaining at end of sector (0-100) */
  mpaBatteryPct: number;
}

/**
 * Extract Race Story table data from timeline + diagnostics + skeleton.
 *
 * Combines:
 * - Optimizer events (timeline.events) → race tactic names
 * - Course features (skeleton.sectors[].course_events) → climbs & cobbles
 * - MPA at sector end → battery percentage
 */
export function extractRaceStoryData(
  timeline: PowerTimeline,
  diagnostics: WorkoutDiagnostics,
  skeleton: CourseSkeleton,
  athlete: FitnessSignature,
): RaceStoryRow[] {
  const sectorNames = buildSectorNames(skeleton);
  const rows: RaceStoryRow[] = [];
  let sectorStart = 0;

  for (let i = 0; i < diagnostics.sector_reports.length; i++) {
    const report = diagnostics.sector_reports[i]!;
    const sectorEnd = sectorStart + report.duration_actual_s;
    const name = sectorNames[report.sector_id] ?? `Sector ${report.sector_id}`;

    // Find timeline events in this sector
    const sectorTimelineEvents = timeline.events.filter((e) => {
      const mid = (e.start_time_s + e.end_time_s) / 2;
      return mid >= sectorStart && mid < sectorEnd;
    });

    // Compute avg power and dominant zone
    const allPowers: number[] = [];
    for (const event of sectorTimelineEvents) {
      allPowers.push(...event.power_profile);
    }
    const avgPower = allPowers.length > 0
      ? allPowers.reduce((s, p) => s + p, 0) / allPowers.length
      : 0;
    const zone = getZone(avgPower, athlete.CP);

    // Collect unique race tactic event names (skip internal types)
    const raceEventNames = new Set<string>();
    for (const e of sectorTimelineEvents) {
      if (!HIDDEN_RACE_EVENT_TYPES.has(e.event_type)) {
        raceEventNames.add(e.event_type);
      }
    }

    // Collect course features from skeleton (only real climbs/cobbles, not neutral ramps or injected)
    const courseFeatures: RaceStoryEvent[] = [];
    const sectorSkeleton = skeleton.sectors[i];
    if (sectorSkeleton) {
      for (const ce of sectorSkeleton.course_events) {
        // Skip neutral start ramp steps
        if (ce.terrain_event_id.startsWith("neutral_ramp")) continue;
        // Skip injected micro-events (positioning, attacks, bridges, etc.)
        if (ce.is_injected) continue;
        // Skip "technical" event types (internal scaffolding)
        if (ce.event_type === "technical") continue;

        const featureType = ce.event_type === "cobbles" ? "cobbles"
          : ce.event_type === "gravel" ? "gravel"
          : "climb";
        courseFeatures.push({
          name: prettifyEventName(ce.terrain_event_id),
          type: featureType,
        });
      }
    }

    // Build events list: course features first (highlighted), then race tactics
    const events: RaceStoryEvent[] = [
      ...courseFeatures,
      ...[...raceEventNames].map((name) => ({
        name,
        type: "race" as const,
      })),
    ];

    // MPA at sector end: find the last timeline event that ends in this sector
    let mpaAtEnd = athlete.PP; // default = full
    for (let j = sectorTimelineEvents.length - 1; j >= 0; j--) {
      mpaAtEnd = sectorTimelineEvents[j]!.mpa_at_end;
      break;
    }

    // Battery percentage: MPA remaining as fraction of (PP - CP) range
    // When MPA = PP → 100%, when MPA = CP → 0%
    const mpaBatteryPct = Math.max(
      0,
      Math.min(100, ((mpaAtEnd - athlete.CP) / (athlete.PP - athlete.CP)) * 100),
    );

    rows.push({
      index: i + 1,
      name,
      duration_s: report.duration_actual_s,
      avgPower: Math.round(avgPower),
      zoneName: zone.name,
      zoneColor: zone.color,
      zoneNumber: zone.zone,
      events,
      mpaBatteryPct: Math.round(mpaBatteryPct),
    });

    sectorStart = sectorEnd;
  }

  return rows;
}
