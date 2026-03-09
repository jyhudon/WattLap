/**
 * Step 2: Event Sequencer
 *
 * Orders selected terrain events within a sector and assigns
 * position_hint_fraction values based on the MPA pattern's dip_timing.
 *
 * Source: Spec Section 9, Step 2 — Sequence Events
 */
import type { CourseEvent, DipTiming, PatternCharacter } from "../types/index.js";

/**
 * Infer dip_timing from the sector's pattern_character when not explicit.
 *
 * Mapping:
 *  - stochastic    → distributed-evenly (random surges, spread out)
 *  - progressive   → front-loaded (fatigue builds early)
 *  - sawtooth      → distributed-evenly (repeated dips, even spacing)
 *  - sustained-drain → back-loaded (cumulative grind builds toward end)
 */
export function inferDipTiming(patternCharacter: PatternCharacter): DipTiming {
  switch (patternCharacter) {
    case "stochastic":
      return "distributed-evenly";
    case "progressive":
      return "front-loaded";
    case "sawtooth":
      return "distributed-evenly";
    case "sustained-drain":
      return "back-loaded";
    default:
      return "distributed-evenly";
  }
}

/**
 * Sequence events within a sector, assigning position_in_sector and
 * position_hint_fraction based on dip_timing strategy.
 *
 * All position_hint_fraction values are clamped to [0.05, 0.95] with
 * a 5% buffer at sector boundaries (spec validation rule).
 */
export function sequenceEvents(
  events: CourseEvent[],
  dipTiming: DipTiming,
  sectorDurationS: number,
): CourseEvent[] {
  if (events.length === 0) return [];

  switch (dipTiming) {
    case "distributed-evenly":
      return distributeEvenly(events, sectorDurationS);
    case "front-loaded":
      return distributeFrontLoaded(events, sectorDurationS);
    case "back-loaded":
      return distributeBackLoaded(events, sectorDurationS);
    case "clustered":
      return distributeClustered(events, sectorDurationS);
    default:
      return distributeEvenly(events, sectorDurationS);
  }
}

/** Space events uniformly across sector. Spec: positioned at 1/(n+1), 2/(n+1), … */
function distributeEvenly(
  events: CourseEvent[],
  sectorDurationS: number,
): CourseEvent[] {
  const n = events.length;
  const spacing = sectorDurationS / (n + 1);

  return events.map((event, index) => ({
    ...event,
    position_in_sector: index,
    position_hint_fraction: clampFraction(((index + 1) * spacing) / sectorDurationS),
  }));
}

/** Cluster events in the first 60% of the sector. */
function distributeFrontLoaded(
  events: CourseEvent[],
  sectorDurationS: number,
  concentration: number = 0.6,
): CourseEvent[] {
  const n = events.length;
  const compressedDuration = sectorDurationS * concentration;
  const spacing = compressedDuration / (n + 1);

  return events.map((event, index) => ({
    ...event,
    position_in_sector: index,
    position_hint_fraction: clampFraction(((index + 1) * spacing) / sectorDurationS),
  }));
}

/** Cluster events in the last 60% of the sector. */
function distributeBackLoaded(
  events: CourseEvent[],
  sectorDurationS: number,
  concentration: number = 0.6,
): CourseEvent[] {
  const n = events.length;
  const offset = sectorDurationS * (1 - concentration);
  const compressedDuration = sectorDurationS * concentration;
  const spacing = compressedDuration / (n + 1);

  return events.map((event, index) => ({
    ...event,
    position_in_sector: index,
    position_hint_fraction: clampFraction(
      (offset + (index + 1) * spacing) / sectorDurationS,
    ),
  }));
}

/** Tight grouping centered at 50% of the sector. */
function distributeClustered(
  events: CourseEvent[],
  sectorDurationS: number,
  centerFraction: number = 0.5,
  tightness: number = 0.3,
): CourseEvent[] {
  const n = events.length;
  const clusterStart = (centerFraction - tightness / 2) * sectorDurationS;
  const clusterDuration = tightness * sectorDurationS;
  const spacing = clusterDuration / (n + 1);

  return events.map((event, index) => ({
    ...event,
    position_in_sector: index,
    position_hint_fraction: clampFraction(
      (clusterStart + (index + 1) * spacing) / sectorDurationS,
    ),
  }));
}

/** Clamp to [0.05, 0.95] — 5% buffer at sector boundaries. */
function clampFraction(f: number): number {
  return Math.max(0.05, Math.min(0.95, f));
}
