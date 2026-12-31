/**
 * Build Course Skeleton from Race Config
 *
 * Converts a RaceConfig (JSON-driven) into a CourseSkeleton by:
 *   1. Scaling the timeline to the target workout duration
 *   2. Grouping obstacles by sector
 *   3. Converting obstacles to CourseEvents with per-instance IF/duration
 *   4. Computing XSS targets per sector
 *
 * Source: Plan Phase 3 — Config-to-Skeleton Converter
 */
import type {
  RaceConfig,
  NeutralStartEvent,
  DifficultyOverlay,
  FitnessSignature,
  ClimbCharacter,
  CourseEvent,
  SectorSkeleton,
  CourseSkeleton,
} from "../types/index.js";
import type { BuildSkeletonOptions } from "./build-skeleton.js";
import { scaleTimeline } from "./scale-timeline.js";
import type { ScaledTimelineItem } from "./scale-timeline.js";
import { calculateSectorXSSTargets } from "./xss-targets.js";
import { validateSkeleton } from "./validate-skeleton.js";
import { SeededRng } from "./rng.js";
import { RACE_EVENT_LIBRARY } from "../optimizer/event-library.js";
import type { RaceEventDef } from "../optimizer/types.js";

// ─── Public API ────────────────────────────────────────────────────────────

export function buildFromRaceConfig(
  config: RaceConfig,
  difficulty: DifficultyOverlay,
  durationMin: number,
  athlete: FitnessSignature,
  options: BuildSkeletonOptions = {},
): CourseSkeleton {
  const workoutDurationS = durationMin * 60;
  const rng = new SeededRng(options.seed ?? Date.now());

  // 1. Scale the timeline (with random durations, obstacle shuffling, and feature budgeting)
  const minGapMin = difficulty.recovery_settings.min_recovery_time_s / 60;
  const timeline = scaleTimeline(config, durationMin, 0.75, rng, minGapMin);

  // 2. Group obstacles by sector
  const sectorMap = groupBySector(timeline, config);

  // 3. Build skeleton sectors
  const sectors: SectorSkeleton[] = [];

  for (const sectorConfig of config.sectors) {
    const sectorId = sectorConfig.id;
    const sectorItems = sectorMap.get(sectorId) ?? [];

    // Compute sector duration from its share of the workout
    const sectorDurationS = workoutDurationS * sectorConfig.duration_share;

    // Resolve focus duration for this sector
    const focusKey = `sector_${sectorId}`;
    const configFocusDurations = config.focus_durations?.[difficulty.level];
    const focusDurationS =
      configFocusDurations?.[focusKey] ??
      difficulty.focus_durations_by_sector?.[focusKey];

    if (focusDurationS === undefined) {
      throw new Error(
        `Missing focus_duration for ${focusKey} in race config or difficulty overlay`,
      );
    }

    // XSS targets from focus duration + sector duration + athlete
    const xssTargets = calculateSectorXSSTargets(
      focusDurationS,
      sectorDurationS,
      athlete,
    );

    // Convert obstacles to CourseEvents
    let courseEvents = buildCourseEvents(
      sectorItems,
      sectorId,
      difficulty,
      rng,
    );

    // Prepend neutral start ramp to sector 1 if config defines one
    if (sectorId === config.sectors[0]?.id) {
      const neutralStart = sectorConfig.events?.find(
        (e) => e.name.toLowerCase().includes("neutral"),
      );
      if (neutralStart) {
        // Find the approach gap duration from the timeline
        const approachGapItem = timeline.find(
          (t) => t.type === "gap" && t.name.includes("Approach"),
        );
        const approachGapS = approachGapItem
          ? approachGapItem.duration_min * 60
          : 0;

        const rampEvents = buildNeutralStartRamp(
          neutralStart,
          sectorId,
          approachGapS,
        );

        // Merge ramp + obstacles, then assign position hints with a single denominator
        courseEvents = [...rampEvents, ...courseEvents];
        const totalEvents = courseEvents.length;
        courseEvents.forEach((e, i) => {
          e.position_in_sector = i;
          e.position_hint_fraction = Math.min(0.999, (i + 1) / (totalEvents + 1));
        });
      }
    }

    // Inject micro-events into large gaps between obstacles (Phase 6)
    courseEvents = injectGapMicroEvents(
      courseEvents,
      sectorItems,
      sectorId,
      difficulty,
      focusDurationS,
      rng,
    );

    sectors.push({
      sector_id: sectorId,
      sector_name: sectorConfig.name,
      duration_fraction: sectorConfig.duration_share,
      duration_target_s: sectorDurationS,
      focus_duration_s: focusDurationS,
      xss_targets: xssTargets,
      course_events: courseEvents,
    });
  }

  const skeleton: CourseSkeleton = {
    workout_duration_s: workoutDurationS,
    athlete,
    difficulty_overlay: difficulty,
    sectors,
  };

  // Validate (with relaxed rules)
  if (!options.skipValidation) {
    validateSkeleton(skeleton);
  }

  return skeleton;
}

// ─── Group timeline items by sector ────────────────────────────────────────

interface SectorTimelineItem {
  item: ScaledTimelineItem;
  /** Gap duration (in seconds) AFTER this obstacle to the next one */
  gapAfterS: number;
}

function groupBySector(
  timeline: ScaledTimelineItem[],
  config: RaceConfig,
): Map<number, SectorTimelineItem[]> {
  const map = new Map<number, SectorTimelineItem[]>();

  // Initialize all sectors (even empty ones)
  for (const sector of config.sectors) {
    map.set(sector.id, []);
  }

  // Walk through the timeline, pairing each obstacle with the gap after it
  for (let i = 0; i < timeline.length; i++) {
    const item = timeline[i]!;
    if (
      (item.type === "climb" || item.type === "cobble" || item.type === "gravel") &&
      item.sector_id !== undefined
    ) {
      // Find the gap immediately after this obstacle
      let gapAfterS = 0;
      if (i + 1 < timeline.length && timeline[i + 1]!.type === "gap") {
        gapAfterS = timeline[i + 1]!.duration_min * 60;
      }

      const list = map.get(item.sector_id);
      if (list) {
        list.push({ item, gapAfterS });
      }
    }
  }

  return map;
}

// ─── Convert obstacles to CourseEvents ──────────────────────────────────────

function buildCourseEvents(
  sectorItems: SectorTimelineItem[],
  sectorId: number,
  difficulty: DifficultyOverlay,
  rng: SeededRng,
): CourseEvent[] {
  if (sectorItems.length === 0) return [];

  // Compute total sector timeline span for position hints
  const firstStart = sectorItems[0]!.item.start_time_min;
  const lastEnd = sectorItems[sectorItems.length - 1]!.item.end_time_min;
  const sectorSpan = lastEnd - firstStart;

  return sectorItems.map((si, index) => {
    const { item, gapAfterS } = si;
    const obstacle = item.obstacle!;
    const isClimb = item.type === "climb";
    const isGravel = item.type === "gravel";

    // Slug for event ID
    const nameSlug = obstacle.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");

    const eventType = isClimb ? "climb" : isGravel ? "gravel" : "cobbles";

    // Duration range in seconds (from scaled range)
    const durationRangeS: [number, number] = item.duration_range_scaled_min
      ? [
          Math.round(item.duration_range_scaled_min[0] * 60),
          Math.round(item.duration_range_scaled_min[1] * 60),
        ]
      : [Math.round(item.duration_min * 60), Math.round(item.duration_min * 60)];

    // Character inference
    const character = obstacle.character ?? inferCharacter(obstacle, isClimb);

    // Duration mode: climbs are MPA-driven, cobbles and gravel are time-based
    const durationMode = isClimb ? "mpa_driven" : "time_based";

    // Position hint: fractional position within sector span
    const positionHint =
      sectorSpan > 0
        ? (item.start_time_min - firstStart) / sectorSpan
        : index / Math.max(sectorItems.length, 1);

    // Ensure position hints are strictly increasing
    const adjustedPositionHint = Math.min(
      Math.max(positionHint, index * 0.001),
      0.999,
    );

    // Recovery: gap after this obstacle, floored by difficulty minimum
    const minRecoveryS = Math.max(
      Math.round(gapAfterS),
      difficulty.recovery_settings.min_recovery_time_s,
    );

    // MPA recovery target based on gap length
    const targetMpaRecoveryPct = deriveRecoveryTarget(gapAfterS);

    // Random IF selection: sample a point within the IF range, then create a narrow window
    const [ifLo, ifHi] = obstacle.if_range;
    const ifSample = ifLo + rng.next() * (ifHi - ifLo);
    // Create a ±0.03 window around the sample, clamped to original range
    const ifWindowLo = Math.max(ifLo, Math.round((ifSample - 0.03) * 1000) / 1000);
    const ifWindowHi = Math.min(ifHi, Math.round((ifSample + 0.03) * 1000) / 1000);

    return {
      event_id: `${eventType}_${sectorId}_${nameSlug}`,
      event_type: eventType as "climb" | "cobbles" | "gravel",
      terrain_event_id: nameSlug,
      duration_range_s: durationRangeS,
      character,
      surface: obstacle.surface ?? (isClimb ? "tarmac" : isGravel ? "gravel" : "cobbles"),

      position_in_sector: index,
      position_hint_fraction: adjustedPositionHint,

      intensity_range: [ifWindowLo, ifWindowHi],

      min_recovery_s: minRecoveryS,
      target_mpa_recovery_pct: targetMpaRecoveryPct,

      duration_mode: durationMode as "mpa_driven" | "time_based",
      xssr_range: obstacle.xssr_range,
    };
  });
}

// ─── Character inference ───────────────────────────────────────────────────

function inferCharacter(
  obstacle: { duration_range_min: [number, number]; if_range: [number, number] },
  isClimb: boolean,
): ClimbCharacter {
  if (!isClimb) return "mixed";

  const midDur =
    (obstacle.duration_range_min[0] + obstacle.duration_range_min[1]) / 2;
  const maxIf = obstacle.if_range[1];

  if (midDur < 2 && maxIf > 1.3) return "explosive";
  if (midDur < 2) return "punchy";
  if (midDur > 3 && maxIf > 1.3) return "sustained";
  if (midDur > 3) return "grinder";
  return "sustained";
}

// ─── Recovery target from gap ──────────────────────────────────────────────

function deriveRecoveryTarget(gapS: number): number | null {
  if (gapS >= 120) return 85;
  if (gapS >= 60) return 70;
  if (gapS >= 30) return 60;
  return null; // Very short gap — no recovery target
}

// ─── Neutral Start Ramp ────────────────────────────────────────────────────

/**
 * Build a staircase ramp from neutral start config.
 *
 * Splits the neutral start (e.g., 10 min, IF 0.6→0.8) into N equal-duration
 * steps with linearly interpolated IF values. Each step becomes a time_based
 * CourseEvent. The optimizer executes each at constant power, creating a
 * smooth staircase warmup ramp.
 *
 * @param neutralStart — from RaceConfig sector events
 * @param sectorId — which sector this belongs to (always sector 1)
 * @param approachGapS — gap in seconds between ramp end and first obstacle
 * @returns Array of CourseEvents representing the ramp steps
 */
const RAMP_STEPS = 10;

function buildNeutralStartRamp(
  neutralStart: NeutralStartEvent,
  sectorId: number,
  approachGapS: number,
): CourseEvent[] {
  const totalDurationS = neutralStart.duration_min * 60;
  const stepDurationS = Math.round(totalDurationS / RAMP_STEPS);
  const ifStart = neutralStart.if_profile.if_start;
  const ifEnd = neutralStart.if_profile.if_end;

  const events: CourseEvent[] = [];

  for (let i = 0; i < RAMP_STEPS; i++) {
    // Linear interpolation of IF for this step
    const stepIfLow = ifStart + (ifEnd - ifStart) * (i / RAMP_STEPS);
    const stepIfHigh = ifStart + (ifEnd - ifStart) * ((i + 1) / RAMP_STEPS);

    // Recovery: only the last ramp step gets the approach gap as recovery
    // Other steps have 0 recovery (they flow directly into the next step)
    const isLastStep = i === RAMP_STEPS - 1;
    const minRecoveryS = isLastStep ? Math.round(approachGapS) : 0;
    const targetMpaRecoveryPct = isLastStep
      ? deriveRecoveryTarget(approachGapS)
      : null;

    events.push({
      event_id: `neutral_${sectorId}_ramp_${i + 1}`,
      event_type: "technical",
      terrain_event_id: `neutral_ramp_${i + 1}`,
      duration_range_s: [stepDurationS, stepDurationS],
      character: "sustained",
      surface: "tarmac",

      position_in_sector: i,
      position_hint_fraction: i / (RAMP_STEPS + 1),

      intensity_range: [
        Math.round(stepIfLow * 1000) / 1000,
        Math.round(stepIfHigh * 1000) / 1000,
      ],

      min_recovery_s: minRecoveryS,
      target_mpa_recovery_pct: targetMpaRecoveryPct,

      duration_mode: "time_based",
    });
  }

  return events;
}

// ─── Gap Micro-Event Injection ──────────────────────────────────────────────

/** Minimum gap duration (seconds) before we consider injecting micro-events */
const MIN_GAP_FOR_INJECTION_S = 180; // 3 minutes
/** Recovery buffer (seconds) reserved at each end of a gap */
const GAP_INJECTION_BUFFER_S = 60;
/** Minimum time between injected events (seconds) */
const MIN_SPACING_BETWEEN_EVENTS_S = 30;

/**
 * Inject random race events into large gaps between obstacles.
 *
 * For each obstacle with a post-gap > 3 minutes:
 *   1. Reserve 60s buffer at start and end of gap (for recovery)
 *   2. Select 1–3 micro-events from the event library based on sector focus
 *   3. Random duration from event's range, random IF from event's range
 *   4. Mark as is_injected: true (optimizer may skip if MPA not recovered)
 *
 * Micro-events are interleaved into the CourseEvent array at the correct
 * position (after the obstacle they follow).
 */
function injectGapMicroEvents(
  courseEvents: CourseEvent[],
  sectorItems: SectorTimelineItem[],
  sectorId: number,
  difficulty: DifficultyOverlay,
  focusDurationS: number,
  rng: SeededRng,
): CourseEvent[] {
  // Filter library by difficulty level
  const availableEvents = RACE_EVENT_LIBRARY.filter((e) =>
    e.allowed_difficulties.includes(difficulty.level),
  );
  if (availableEvents.length === 0) return courseEvents;

  // Filter by focus duration profile — what kind of events suit this sector
  const suitableEvents = filterByFocusDuration(availableEvents, focusDurationS);
  if (suitableEvents.length === 0) return courseEvents;

  const result: CourseEvent[] = [];
  let injectionCounter = 0;
  // Never reset, so event IDs stay unique when several gaps in a sector draw
  // the same library event.
  let injectedInSector = 0;

  for (let i = 0; i < courseEvents.length; i++) {
    const ce = courseEvents[i]!;
    result.push(ce);

    // Skip neutral start ramp steps and injected events
    if (ce.event_type === "technical" || ce.is_injected) continue;

    // Check if this course event has a large enough gap after it
    const gapS = ce.min_recovery_s;
    if (gapS < MIN_GAP_FOR_INJECTION_S) continue;

    // Available time for micro-events (minus buffers)
    const availableTimeS = gapS - 2 * GAP_INJECTION_BUFFER_S;
    if (availableTimeS < 30) continue;

    // Decide how many micro-events to inject (1–3 based on gap size)
    const maxEvents = Math.min(3, Math.floor(availableTimeS / 60));
    const eventCount = rng.nextInt(1, maxEvents);

    let usedTimeS = 0;

    for (let j = 0; j < eventCount; j++) {
      const remainingS = availableTimeS - usedTimeS;
      if (remainingS < 30) break;

      // Pick a random event from suitable pool
      const eventDef = suitableEvents[rng.nextInt(0, suitableEvents.length - 1)]!;

      // Random duration from event's range, clamped to remaining time
      const [durLo, durHi] = eventDef.duration_range_s;
      const rawDur = durLo + rng.next() * (durHi - durLo);
      const durationS = Math.round(Math.min(rawDur, remainingS - MIN_SPACING_BETWEEN_EVENTS_S));
      if (durationS < 10) break;

      // Random IF from event's range
      const [ifLo, ifHi] = eventDef.if_range;
      const ifSample = ifLo + rng.next() * (ifHi - ifLo);
      const ifWindowLo = Math.max(ifLo, Math.round((ifSample - 0.02) * 1000) / 1000);
      const ifWindowHi = Math.min(ifHi, Math.round((ifSample + 0.02) * 1000) / 1000);

      // Recovery after this micro-event (30–90s randomized)
      const recoveryAfterS = Math.round(30 + rng.next() * 60);

      // Determine event type and character
      const isSupra = eventDef.duration_mode === "mpa_driven";
      const eventType = isSupra ? "climb" : "technical";
      const character = inferCharacterFromEventDef(eventDef);

      injectionCounter++;
      injectedInSector++;
      result.push({
        event_id: `injected_${sectorId}_${eventDef.id}_${injectedInSector}`,
        event_type: eventType as "climb" | "cobbles" | "technical",
        terrain_event_id: eventDef.id,
        duration_range_s: [durationS, durationS],
        character,
        surface: "tarmac",

        position_in_sector: ce.position_in_sector,
        position_hint_fraction: ce.position_hint_fraction + 0.001 * (j + 1),

        intensity_range: [ifWindowLo, ifWindowHi],

        min_recovery_s: recoveryAfterS,
        target_mpa_recovery_pct: 70,

        duration_mode: eventDef.duration_mode,
        is_injected: true,
      });

      usedTimeS += durationS + recoveryAfterS;
    }

    // Reduce the original event's min_recovery_s to account for time consumed by micro-events
    if (usedTimeS > 0 && injectionCounter > 0) {
      const originalEvent = result[result.length - 1 - injectionCounter]!;
      // Don't reference original — find the non-injected event we just pushed
      // The original ce is at result[result.length - 1 - eventCount_of_injected]
      // Simplify: just reduce ce's min_recovery_s
      ce.min_recovery_s = Math.max(
        difficulty.recovery_settings.min_recovery_time_s,
        GAP_INJECTION_BUFFER_S,
      );
    }
    injectionCounter = 0;
  }

  // Re-number positions sequentially
  result.forEach((e, idx) => {
    e.position_in_sector = idx;
  });

  return result;
}

/**
 * Filter race events by sector focus duration profile.
 *
 * - Long focus (>600s): endurance → positioning, tempo, moderate surge
 * - Medium focus (180–600s): threshold → attacks, surges, chase, bridges, tempo
 * - Short focus (<180s): VO2max/sprint → sprints, hard attacks, bridges
 */
function filterByFocusDuration(
  events: RaceEventDef[],
  focusDurationS: number,
): RaceEventDef[] {
  if (focusDurationS > 600) {
    // Long focus: endurance sectors — moderate events only
    const allowed = new Set(["positioning", "tempo", "surge", "chase"]);
    return events.filter((e) => allowed.has(e.category));
  }
  if (focusDurationS >= 180) {
    // Medium focus: threshold/VO2 sectors — most events
    const allowed = new Set(["attack", "surge", "chase", "bridge", "tempo", "positioning"]);
    return events.filter((e) => allowed.has(e.category));
  }
  // Short focus: aggressive sectors — high intensity events
  const allowed = new Set(["sprint", "attack", "bridge", "surge", "chase"]);
  return events.filter((e) => allowed.has(e.category));
}

/**
 * Infer a ClimbCharacter from a race event definition for injected micro-events.
 */
function inferCharacterFromEventDef(eventDef: RaceEventDef): ClimbCharacter {
  const midIf = (eventDef.if_range[0] + eventDef.if_range[1]) / 2;
  const midDur = (eventDef.duration_range_s[0] + eventDef.duration_range_s[1]) / 2;

  if (midDur < 20 && midIf > 1.3) return "explosive";
  if (midDur < 60 && midIf > 1.1) return "punchy";
  if (midDur > 120) return "grinder";
  if (midIf > 1.0) return "sustained";
  return "mixed";
}
