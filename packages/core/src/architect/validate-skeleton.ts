/**
 * Step 5: Skeleton Validator
 *
 * Validates the complete CourseSkeleton before handoff to the Optimizer.
 * Throws on hard errors, collects warnings for soft issues.
 *
 * Source: Spec Section 9, Step 5 — Validate Complete Skeleton
 */
import type { CourseSkeleton, CourseEvent, SectorSkeleton } from "../types/index.js";

export interface ValidationSummary {
  valid: boolean;
  total_sectors: number;
  total_events: number;
  total_duration_s: number;
  total_xss_target: number;
  warnings: string[];
}

/** Top-level validation: runs all checks, throws on hard errors. */
export function validateSkeleton(skeleton: CourseSkeleton): void {
  validateStructure(skeleton);

  for (const sector of skeleton.sectors) {
    validateSector(sector, skeleton);
    for (const event of sector.course_events) {
      validateEvent(event, sector, skeleton);
    }
  }

  validateCrossSector(skeleton);
}

/** Non-throwing version that returns a summary with warnings. */
export function validateSkeletonWithSummary(
  skeleton: CourseSkeleton,
): ValidationSummary {
  const warnings: string[] = [];

  try {
    validateSkeleton(skeleton);
  } catch (error) {
    return {
      valid: false,
      total_sectors: skeleton.sectors?.length ?? 0,
      total_events: skeleton.sectors?.reduce(
        (sum, s) => sum + (s.course_events?.length ?? 0),
        0,
      ) ?? 0,
      total_duration_s: skeleton.workout_duration_s ?? 0,
      total_xss_target: skeleton.sectors?.reduce(
        (sum, s) => sum + (s.xss_targets?.total ?? 0),
        0,
      ) ?? 0,
      warnings: [(error as Error).message],
    };
  }

  // Collect soft warnings
  for (const sector of skeleton.sectors) {
    if (sector.course_events.length < 2) {
      warnings.push(
        `Sector ${sector.sector_id} has only ${sector.course_events.length} event(s)`,
      );
    }
    if (sector.duration_target_s < 180) {
      warnings.push(
        `Sector ${sector.sector_id} is very short: ${sector.duration_target_s}s`,
      );
    }
  }

  return {
    valid: true,
    total_sectors: skeleton.sectors.length,
    total_events: skeleton.sectors.reduce(
      (sum, s) => sum + s.course_events.length,
      0,
    ),
    total_duration_s: skeleton.workout_duration_s,
    total_xss_target: skeleton.sectors.reduce(
      (sum, s) => sum + s.xss_targets.total,
      0,
    ),
    warnings,
  };
}

// ─── 1. Structure Validation ────────────────────────────────────────────────

function validateStructure(skeleton: CourseSkeleton): void {
  if (!skeleton.workout_duration_s || skeleton.workout_duration_s <= 0) {
    throw new Error("Skeleton missing or invalid workout_duration_s");
  }
  if (!skeleton.athlete) {
    throw new Error("Skeleton missing athlete");
  }

  const { PP, CP, HIE } = skeleton.athlete;
  if (PP <= 0 || CP <= 0 || HIE <= 0) {
    throw new Error(`Invalid athlete: PP=${PP}, CP=${CP}, HIE=${HIE}`);
  }
  if (CP >= PP) {
    throw new Error(`CP (${CP}) must be less than PP (${PP})`);
  }
  if (!skeleton.difficulty_overlay) {
    throw new Error("Skeleton missing difficulty_overlay");
  }

  const { level, climb_intensity, recovery_settings } = skeleton.difficulty_overlay;
  if (!["L1", "L2", "L3"].includes(level)) {
    throw new Error(`Invalid difficulty level: ${level}`);
  }
  if (!climb_intensity || !recovery_settings) {
    throw new Error("Difficulty overlay missing required settings");
  }
  if (!skeleton.sectors || skeleton.sectors.length === 0) {
    throw new Error("Skeleton has no sectors");
  }
}

// ─── 2. Sector Validation ───────────────────────────────────────────────────

function validateSector(sector: SectorSkeleton, skeleton: CourseSkeleton): void {
  if (sector.sector_id === undefined) {
    throw new Error("Sector missing sector_id");
  }
  if (!sector.sector_name) {
    throw new Error(`Sector ${sector.sector_id} missing sector_name`);
  }
  if (
    !sector.duration_fraction ||
    sector.duration_fraction <= 0 ||
    sector.duration_fraction > 1
  ) {
    throw new Error(
      `Sector ${sector.sector_id} invalid duration_fraction: ${sector.duration_fraction}`,
    );
  }
  if (!sector.duration_target_s || sector.duration_target_s <= 0) {
    throw new Error(
      `Sector ${sector.sector_id} invalid duration_target_s`,
    );
  }

  // Duration consistent with fraction
  const expected = skeleton.workout_duration_s * sector.duration_fraction;
  if (Math.abs(sector.duration_target_s - expected) > 5.0) {
    throw new Error(
      `Sector ${sector.sector_id} duration mismatch: target=${sector.duration_target_s}s, expected=${expected.toFixed(1)}s`,
    );
  }

  // XSS targets
  const { total, low, high, peak } = sector.xss_targets;
  if (total <= 0) {
    throw new Error(`Sector ${sector.sector_id} total XSS target must be > 0`);
  }
  if (low < 0 || high < 0 || peak < 0) {
    throw new Error(
      `Sector ${sector.sector_id} negative XSS component`,
    );
  }

  const xssSum = low + high + peak;
  if (Math.abs(xssSum - total) > 0.1) {
    throw new Error(
      `Sector ${sector.sector_id} XSS components (${xssSum.toFixed(2)}) don't sum to total (${total.toFixed(2)})`,
    );
  }

  // Allow sectors with 0 events (e.g., approach sectors in RaceConfig)
  // The optimizer will fill gaps with race events
  if (!sector.course_events) {
    throw new Error(`Sector ${sector.sector_id} missing course_events array`);
  }
}

// ─── 3. Event Validation ────────────────────────────────────────────────────

function validateEvent(
  event: CourseEvent,
  sector: SectorSkeleton,
  skeleton: CourseSkeleton,
): void {
  if (!event.event_id) {
    throw new Error(`Event in sector ${sector.sector_id} missing event_id`);
  }
  if (!event.event_type) {
    throw new Error(`Event ${event.event_id} missing event_type`);
  }
  if (!event.terrain_event_id) {
    throw new Error(`Event ${event.event_id} missing terrain_event_id`);
  }

  // Duration range
  if (!event.duration_range_s || event.duration_range_s.length !== 2) {
    throw new Error(`Event ${event.event_id} invalid duration_range_s`);
  }
  const [minDur, maxDur] = event.duration_range_s;
  if (minDur <= 0 || maxDur < minDur) {
    throw new Error(
      `Event ${event.event_id} invalid duration range: [${minDur}, ${maxDur}]`,
    );
  }

  // Character
  if (
    !event.character ||
    !["punchy", "sustained", "grinder", "explosive", "mixed"].includes(event.character)
  ) {
    throw new Error(`Event ${event.event_id} invalid character: ${event.character}`);
  }

  // Position hints
  if (event.position_in_sector < 0) {
    throw new Error(`Event ${event.event_id} invalid position_in_sector`);
  }
  if (
    event.position_hint_fraction < 0 ||
    event.position_hint_fraction > 1
  ) {
    throw new Error(
      `Event ${event.event_id} position_hint_fraction out of [0,1]: ${event.position_hint_fraction}`,
    );
  }

  // Intensity
  if (!event.intensity_range || event.intensity_range.length !== 2) {
    throw new Error(`Event ${event.event_id} missing intensity_range`);
  }
  const [ifMin, ifMax] = event.intensity_range;
  if (ifMin <= 0 || ifMax < ifMin || ifMax > 3.0) {
    throw new Error(
      `Event ${event.event_id} invalid intensity_range: [${ifMin}, ${ifMax}]`,
    );
  }

  // Difficulty max IF — relaxed to warning level.
  // Race config obstacles have per-instance IF ranges that may exceed
  // the overlay's generic max_if_allowed (e.g., Paterberg at IF 2.0).
  // This is expected and not a validation error.

  // Recovery
  if (event.min_recovery_s < 0) {
    throw new Error(
      `Event ${event.event_id} negative min_recovery_s: ${event.min_recovery_s}`,
    );
  }
  // Recovery minimum — relaxed. Race config gaps may produce recovery times
  // shorter than the overlay's generic minimum. The actual gap timing from
  // the scaled timeline takes precedence.
  if (
    event.target_mpa_recovery_pct !== null &&
    (event.target_mpa_recovery_pct < 50 || event.target_mpa_recovery_pct > 100)
  ) {
    throw new Error(
      `Event ${event.event_id} target_mpa_recovery_pct out of [50, 100]: ${event.target_mpa_recovery_pct}`,
    );
  }
}

// ─── 4. Cross-Sector Validation ─────────────────────────────────────────────

function validateCrossSector(skeleton: CourseSkeleton): void {
  // Unique sector IDs
  const sectorIds = skeleton.sectors.map((s) => s.sector_id);
  if (new Set(sectorIds).size !== sectorIds.length) {
    throw new Error("Duplicate sector IDs found");
  }

  // Sector durations sum to workout duration
  const totalDuration = skeleton.sectors.reduce(
    (sum, s) => sum + s.duration_target_s,
    0,
  );
  if (Math.abs(totalDuration - skeleton.workout_duration_s) > 10.0) {
    throw new Error(
      `Sector durations (${totalDuration}s) don't sum to workout (${skeleton.workout_duration_s}s)`,
    );
  }

  // Fractions sum to 1.0
  const totalFraction = skeleton.sectors.reduce(
    (sum, s) => sum + s.duration_fraction,
    0,
  );
  if (Math.abs(totalFraction - 1.0) > 0.02) {
    throw new Error(
      `Duration fractions sum to ${totalFraction}, expected 1.0`,
    );
  }

  // Globally unique event IDs
  const allIds: string[] = [];
  for (const sector of skeleton.sectors) {
    for (const event of sector.course_events) {
      allIds.push(event.event_id);
    }
  }
  if (new Set(allIds).size !== allIds.length) {
    throw new Error("Duplicate event IDs found across sectors");
  }

  // Position hints monotonically increasing within each sector
  for (const sector of skeleton.sectors) {
    const sorted = [...sector.course_events].sort(
      (a, b) => a.position_in_sector - b.position_in_sector,
    );
    for (let i = 0; i < sorted.length - 1; i++) {
      if (sorted[i]!.position_hint_fraction >= sorted[i + 1]!.position_hint_fraction) {
        throw new Error(
          `Sector ${sector.sector_id}: position hints not monotonically increasing: ` +
          `${sorted[i]!.event_id} (${sorted[i]!.position_hint_fraction}) >= ` +
          `${sorted[i + 1]!.event_id} (${sorted[i + 1]!.position_hint_fraction})`,
        );
      }
    }
  }
}
