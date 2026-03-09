/**
 * buildCourseSkeleton — orchestrates the full Architect pipeline.
 *
 * Supports two input modes:
 *   - RaceBlueprint (legacy): abstract template with random climb selection
 *   - RaceConfig (new): concrete JSON config with deterministic scaling
 *
 * For RaceBlueprint:
 *   1. Select terrain events per sector (terrain-selector)
 *   2. Sequence events within sector (sequencer)
 *   3. Apply intensity hints (intensity-hints)
 *   4. Set recovery requirements (recovery-requirements)
 *   5. Validate skeleton (validate-skeleton)
 *
 * For RaceConfig:
 *   1. Scale timeline to target duration (scale-timeline)
 *   2. Convert obstacles to CourseEvents (build-from-config)
 *   3. Validate skeleton
 *
 * Source: Spec Section 9, buildCourseSkeleton function
 */
import type {
  FitnessSignature,
  RaceBlueprint,
  RaceConfig,
  DifficultyOverlay,
  CourseSkeleton,
} from "../types/index.js";
import { SeededRng } from "./rng.js";
import { selectTerrainEvents } from "./terrain-selector.js";
import { sequenceEvents, inferDipTiming } from "./sequencer.js";
import { applyIntensityHints } from "./intensity-hints.js";
import { setRecoveryRequirements } from "./recovery-requirements.js";
import { calculateSectorXSSTargets } from "./xss-targets.js";
import { validateSkeleton } from "./validate-skeleton.js";
import { buildFromRaceConfig } from "./build-from-config.js";

export interface BuildSkeletonOptions {
  /** RNG seed for reproducibility. Defaults to Date.now(). */
  seed?: number;
  /** Skip validation (useful in tests). Defaults to false. */
  skipValidation?: boolean;
}

/**
 * Build a course skeleton from either a RaceBlueprint or RaceConfig.
 * Detects input type automatically via duck-typing on `total_duration_min`.
 */
export function buildCourseSkeleton(
  blueprintOrConfig: RaceBlueprint | RaceConfig,
  difficulty: DifficultyOverlay,
  durationMin: number,
  athlete: FitnessSignature,
  options: BuildSkeletonOptions = {},
): CourseSkeleton {
  // Detect input type: RaceConfig has total_duration_min, RaceBlueprint does not
  if ("total_duration_min" in blueprintOrConfig) {
    return buildFromRaceConfig(
      blueprintOrConfig as RaceConfig,
      difficulty,
      durationMin,
      athlete,
      options,
    );
  }

  // Legacy RaceBlueprint pipeline
  return buildFromBlueprint(
    blueprintOrConfig as RaceBlueprint,
    difficulty,
    durationMin,
    athlete,
    options,
  );
}

// ─── Legacy Blueprint Pipeline ─────────────────────────────────────────────

function buildFromBlueprint(
  blueprint: RaceBlueprint,
  difficulty: DifficultyOverlay,
  durationMin: number,
  athlete: FitnessSignature,
  options: BuildSkeletonOptions = {},
): CourseSkeleton {
  const rng = new SeededRng(options.seed ?? Date.now());
  const workoutDurationS = durationMin * 60;

  const skeleton: CourseSkeleton = {
    workout_duration_s: workoutDurationS,
    athlete,
    difficulty_overlay: difficulty,
    sectors: [],
  };

  for (const sectorSpec of blueprint.sectors) {
    const sectorDurationS = workoutDurationS * sectorSpec.duration_fraction;

    // Resolve focus duration for this sector.
    // Priority: blueprint.focus_durations[level] → difficulty overlay fallback
    const focusKey = `sector_${sectorSpec.id}`;
    const blueprintFocusDurations = blueprint.focus_durations?.[difficulty.level];
    const focusDurationS =
      blueprintFocusDurations?.[focusKey] ??
      difficulty.focus_durations_by_sector?.[focusKey];
    if (focusDurationS === undefined) {
      throw new Error(
        `Missing focus_duration for ${focusKey} in blueprint or difficulty overlay`,
      );
    }

    // XSS targets from focus duration + sector duration + athlete
    const xssTargets = calculateSectorXSSTargets(
      focusDurationS,
      sectorDurationS,
      athlete,
    );

    // Step 1: Select terrain events
    let events = selectTerrainEvents(
      blueprint.terrain_library,
      sectorSpec,
      sectorDurationS,
      rng,
    );

    // Step 2: Sequence events
    const dipTiming =
      sectorSpec.mpa_pattern.dip_timing ??
      inferDipTiming(sectorSpec.mpa_pattern.pattern_character);

    events = sequenceEvents(events, dipTiming, sectorDurationS);

    // Step 3: Apply intensity hints
    events = applyIntensityHints(events, difficulty);

    // Step 4: Set recovery requirements
    events = setRecoveryRequirements(events, difficulty, sectorSpec.mpa_pattern);

    skeleton.sectors.push({
      sector_id: sectorSpec.id,
      sector_name: sectorSpec.name,
      duration_fraction: sectorSpec.duration_fraction,
      duration_target_s: sectorDurationS,
      focus_duration_s: focusDurationS,
      xss_targets: xssTargets,
      course_events: events,
    });
  }

  // Step 5: Validate
  if (!options.skipValidation) {
    validateSkeleton(skeleton);
  }

  return skeleton;
}
